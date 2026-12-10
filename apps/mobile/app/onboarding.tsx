import { useLingui } from "@lingui/react/macro";
import { useTimeout } from "@rakazo/chat-ui/hooks";
import type { BotAvatarSet } from "@rakazo/contracts";
import { MEMORY_INDEX_PATH, resolveBotAvatarSet } from "@rakazo/contracts";
import {
  botLookState,
  botLookWithShape,
  newBotLook,
  newBotLookInput,
} from "@rakazo/core";
import { bestEffort } from "@rakazo/logging/best-effort";
import { botColors } from "@rakazo/ui-tokens";
import type { Href } from "expo-router";
import { Stack, useNavigation, useRouter } from "expo-router";
import { CommonActions } from "expo-router/react-navigation";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  OnboardingContinue,
  OnboardingProgress,
  OnboardingScreenMotion,
  OnboardingTitleBlock,
  OnboardingTopBar,
} from "../components/onboarding/onboarding-chrome";
import { OnboardingIntro } from "../components/onboarding/onboarding-intro";
import type { OnboardingStageTarget } from "../components/onboarding/onboarding-stage";
import { OnboardingStage } from "../components/onboarding/onboarding-stage";
import { OnboardingStepBody } from "../components/onboarding/onboarding-steps";
import { loadSessionToken } from "../lib/api/session";
import { errorText } from "../lib/api/user-error";
import { updateAccountName } from "../lib/auth/api-auth";
import { explicitSignInRoute } from "../lib/auth/auth-routing";
import { isPaywallShown } from "../lib/billing/billing";
import { createInboxBot } from "../lib/inbox/create-inbox-bot";
import { useMobileTokens } from "../lib/native/native";
import { registerPushToken } from "../lib/notifications/push";
import {
  agentNameFor,
  useOnboardingScreenCopy,
  useOpeningMessage,
} from "../lib/onboarding/onboarding-copy";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from "../lib/onboarding/onboarding-draft";
import type { OnboardingAnswers } from "../lib/onboarding/onboarding-options";
import {
  EMPTY_ONBOARDING_ANSWERS,
  keptIds,
  onboardingSuggestions,
  painsForRole,
  shapeForAnswers,
} from "../lib/onboarding/onboarding-options";
import type { OnboardingStageKind, OnboardingStep } from "../lib/onboarding/onboarding-poses";
import { ONBOARDING_STEP_COUNT, stageKindFor } from "../lib/onboarding/onboarding-poses";
import { markOnboardingSeen } from "../lib/onboarding/onboarding-seen";
import { accountRpcQuery, useSave } from "../lib/query/query";
import { useScreenQuery } from "../lib/query/screen-query";
import { sparkProductEnabled, storeSubscriptionsEnabled } from "../lib/spark/product";
import { sparkScreen } from "../lib/spark/spark-screen";

type Look = ReturnType<typeof newBotLook>;
type FinishPhase = "creating" | "notify";

export default function OnboardingRoute() {
  return sparkScreen(sparkProductEnabled(), <Onboarding />);
}

function Onboarding() {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const [hydrated, setHydrated] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const me = useScreenQuery(accountRpcQuery("me"), { enabled: signedIn });
  const [answers, setAnswers] = useState<OnboardingAnswers>(EMPTY_ONBOARDING_ANSWERS);
  const [step, setStep] = useState<OnboardingStep>(1);
  const [phase, setPhase] = useState<"questions" | "awaiting-auth">("questions");
  const [finish, setFinish] = useState<FinishPhase | null>(null);
  const [forward, setForward] = useState(true);
  const [width, setWidth] = useState(0);
  const reducedMotion = useReducedMotion() === true;
  // The opening plays once, on a fresh start. A resumed flow goes straight to its screen.
  const [intro, setIntro] = useState(false);
  const [introTarget, setIntroTarget] = useState<OnboardingStageTarget | null>(null);
  const [creating, setCreating] = useState<"idle" | "building" | "ready">("idle");
  const [look, setLook] = useState<Look>(() => {
    const fresh = newBotLook();
    return { ...fresh, color: botColors[4] };
  });
  const created = useRef(false);
  const chat = useRef<Href | null>(null);
  const checkedBots = useRef(false);
  const avatarSet: BotAvatarSet = me.data ? resolveBotAvatarSet(me.data.botAvatarSet) : "organic";
  const copy = useOnboardingScreenCopy(answers);
  const opening = useOpeningMessage(answers);
  const plainColor = botLookState(look.color).color;
  const shape = answers.shape ?? shapeForAnswers(answers.role, answers.tasks);
  const shapedColor = botLookWithShape(plainColor, shape);
  const previewLook = { ...look, color: shapedColor };
  const kind: OnboardingStageKind =
    finish === "notify"
      ? "calm"
      : finish === "creating"
        ? creating === "ready"
          ? "celebrate"
          : "building"
        : stageKindFor(step);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadOnboardingDraft(), loadSessionToken()]).then(([draft, token]) => {
      if (cancelled) return;
      setIntro(!reducedMotion && (!draft || (draft.step === 1 && draft.phase === "questions")));
      if (draft) {
        setAnswers(draft.answers);
        setStep(draft.step);
        setPhase(draft.phase);
        setLook({ id: draft.lookId, identity: draft.identity, color: draft.color });
        if (draft.phase === "awaiting-auth" && token) setFinish("creating");
      }
      setSignedIn(Boolean(token));
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydrated || finish) return;
    void saveOnboardingDraft({
      step,
      phase,
      answers,
      color: plainColor,
      lookId: look.id,
      identity: look.identity,
    });
  }, [answers, finish, hydrated, look.id, look.identity, phase, plainColor, step]);

  // If the stage never reports where it is, the opening still ends.
  useTimeout(() => setIntro(false), intro ? 4500 : null);

  useTimeout(
    () => setFinish("notify"),
    creating === "ready" && finish === "creating" ? 900 : null,
    creating,
  );

  const creation = useSave({
    save: async (
      input: { name: string; color: string; id?: string; avatarFamily?: number },
      send,
    ) => {
      const existing = await send("bots/list", undefined).catch(() => null);
      if (existing === null) throw new Error(t`Could not create agent`);
      if (existing.length > 0) return "exists" as const;
      const outcome = await createInboxBot({
        input,
        send,
        openChat: (href) => {
          chat.current = href;
        },
      });
      const botId = input.id;
      if (outcome === "created" && botId) {
        // What onboarding learned goes to the agent's memory, not into the chat as a message.
        await bestEffort(
          "onboarding memory",
          (async () => {
            const docs = await send("memory/list", { botId });
            const index = docs.find((doc) => doc.path === MEMORY_INDEX_PATH);
            if (!index) return;
            await send("memory/update", {
              documentId: index.id,
              content: `${index.content.trimEnd()}\n\n${opening}\n`,
              expectedRevision: index.revision,
            });
          })(),
        );
      }
      return outcome;
    },
    onSaved: (outcome) => {
      if (outcome === "exists") {
        void leaveWithoutCreating();
        return;
      }
      if (outcome === "created") {
        created.current = true;
        setCreating("ready");
        return;
      }
      setCreating("idle");
      setFinish(null);
    },
    onFailed: () => setCreating("idle"),
  });

  useEffect(() => {
    if (!hydrated || !signedIn || finish !== "creating" || checkedBots.current) return;
    if (creating !== "idle" || created.current) return;
    checkedBots.current = true;
    setCreating("building");
    const profileName = answers.name.trim();
    if (profileName) void updateAccountName(profileName).catch(() => undefined);
    creation.run({
      name: agentNameFor(answers),
      ...newBotLookInput(avatarSet, previewLook),
      id: look.id,
    });
  }, [answers, avatarSet, creating, creation, hydrated, look.id, previewLook, signedIn, finish]);

  function go(next: OnboardingStep, isForward: boolean) {
    setForward(isForward);
    setStep(next);
    setPhase("questions");
  }

  function next() {
    if (finish === "notify") {
      void finishFlow(true);
      return;
    }
    if (step === 3 && answers.tasks.length === 0) {
      // The pains picked a moment ago choose which examples start ticked.
      setAnswers({
        ...answers,
        tasks: onboardingSuggestions({ role: answers.role, pains: answers.pains, tools: [] }),
      });
    }
    if (step === 6) {
      const nextAnswers = { ...answers, shape };
      setAnswers(nextAnswers);
      if (signedIn) {
        checkedBots.current = false;
        setCreating("idle");
        setPhase("awaiting-auth");
        void saveOnboardingDraft({
          step: 6,
          phase: "awaiting-auth",
          answers: nextAnswers,
          color: plainColor,
          lookId: look.id,
          identity: look.identity,
        });
        setFinish("creating");
        return;
      }
      setPhase("awaiting-auth");
      void saveOnboardingDraft({
        step: 4,
        phase: "awaiting-auth",
        answers: nextAnswers,
        color: plainColor,
        lookId: look.id,
        identity: look.identity,
      }).then(() => router.replace("/sign-in"));
      return;
    }
    go((step + 1) as OnboardingStep, true);
  }

  /** Someone with an account leaves the questions for sign-in, and nothing is created. */
  async function signInInstead() {
    await clearOnboardingDraft();
    router.replace(explicitSignInRoute);
  }

  async function leaveWithoutCreating() {
    await clearOnboardingDraft();
    if (me.data?.userId) await markOnboardingSeen(me.data.userId);
    router.replace("/");
  }

  async function finishFlow(allow: boolean) {
    if (allow) await registerPushToken();
    await clearOnboardingDraft();
    if (me.data?.userId) await markOnboardingSeen(me.data.userId);
    const href = chat.current;
    if (!href || typeof href === "string") {
      router.replace(href ?? "/");
      offerSubscription(href);
      return;
    }
    // The new agent's chat opens over the chat list, so Back leads home.
    const stack = navigation.getState();
    if (!stack) {
      router.replace(href);
      return;
    }
    navigation.dispatch(
      CommonActions.reset({
        ...stack,
        index: 1,
        routes: [{ name: "index" }, { name: href.pathname.slice(1), params: href.params }],
      }),
    );
    offerSubscription(href);
  }

  /** The last step: the subscription, over the new agent's chat, which it greets once paid. */
  function offerSubscription(href: Href | null) {
    if (!storeSubscriptionsEnabled() || isPaywallShown()) return;
    const botId =
      href && typeof href !== "string" && typeof href.params?.botId === "string"
        ? href.params.botId
        : undefined;
    router.push({
      pathname: "/paywall",
      params: botId ? { dismissible: "1", introduce: botId } : { dismissible: "1" },
    });
  }

  if (!hydrated) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: tokens.background,
        }}
      >
        <ActivityIndicator color={tokens.mutedForeground} />
      </View>
    );
  }

  const questioning = finish === null;
  const ready = questioning ? canContinue(step, answers) : true;
  const continueLabel = finish === "notify" ? copy.allow : copy.continue;
  const title =
    finish === "notify"
      ? copy.notifyTitle
      : finish === "creating"
        ? copy.creatingTitle
        : titleFor(step, copy);
  const body =
    finish === "notify"
      ? copy.notifyBody
      : finish === "creating"
        ? copy.creatingBody
        : bodyFor(step, copy);
  const motionKey = finish === "notify" ? 6 : finish === "creating" ? 5 : step;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: tokens.background }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Stack.Screen options={{ headerShown: false, gestureEnabled: step === 1 && questioning }} />
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24,
          paddingTop: insets.top + 4,
          paddingBottom: Math.max(insets.bottom, 12),
        }}
      >
        {questioning ? <OnboardingProgress step={step} total={ONBOARDING_STEP_COUNT} /> : null}
        <OnboardingTopBar
          showBack={questioning && step > 1}
          showSkip={finish === "notify" || (questioning && step === 1 && !signedIn)}
          backLabel={copy.back}
          skipLabel={finish === "notify" ? copy.later : copy.haveAccount}
          onBack={() => go(Math.max(1, step - 1) as OnboardingStep, false)}
          onSkip={() => void (finish === "notify" ? finishFlow(false) : signInInstead())}
        />
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 12, flexGrow: 1 }}
        >
          {width > 0 && kind !== "hero" ? (
            <OnboardingStage
              kind={kind}
              celebrate={kind === "celebrate"}
              width={width - 48}
              hold={intro}
              onMeasured={(target) => setIntroTarget((current) => current ?? target)}
            />
          ) : null}
          <OnboardingScreenMotion stepKey={motionKey} forward={forward}>
            <OnboardingTitleBlock title={title} body={body} />
            {questioning ? (
              <OnboardingStepBody
                step={step}
                answers={answers}
                look={previewLook}
                shape={shape}
                focusName={!intro}
                avatarSet={avatarSet}
                plainColor={plainColor}
                onAnswers={setAnswers}
                onColor={(color) => setLook((current) => ({ ...current, color }))}
              />
            ) : null}
            {creation.error && finish === "creating" && creating === "idle" ? (
              <Text accessibilityRole="alert" style={{ color: tokens.destructive, marginTop: 12 }}>
                {errorText(creation.error, t`Could not create agent`)}
              </Text>
            ) : null}
          </OnboardingScreenMotion>
        </ScrollView>
        {finish === "creating" ? null : (
          <OnboardingContinue
            label={continueLabel}
            disabled={!ready}
            busy={creation.pending}
            wait={false}
            stepKey={motionKey}
            onPress={next}
          />
        )}
        {finish === "creating" && creating === "idle" && creation.error ? (
          <OnboardingContinue
            label={copy.continue}
            disabled={false}
            busy={false}
            wait={false}
            stepKey={motionKey}
            onPress={() => {
              setCreating("building");
              creation.run({
                name: agentNameFor(answers),
                ...newBotLookInput(avatarSet, previewLook),
                id: look.id,
              });
            }}
          />
        ) : null}
      </View>
      {intro ? (
        <OnboardingIntro title={copy.welcome} target={introTarget} onDone={() => setIntro(false)} />
      ) : null}
    </KeyboardAvoidingView>
  );
}

function canContinue(step: OnboardingStep, answers: OnboardingAnswers) {
  switch (step) {
    case 1:
      return answers.name.trim().length > 0;
    case 2:
      return (
        answers.role !== null && (answers.role !== "other" || answers.roleOther.trim().length > 0)
      );
    case 3:
      return keptIds(answers.pains, painsForRole(answers.role)).length > 0;
    case 4:
      return answers.tasks.length > 0;
    case 5:
      return true;
    case 6:
      return agentNameFor(answers).trim().length > 0;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function titleFor(step: OnboardingStep, copy: ReturnType<typeof useOnboardingScreenCopy>) {
  const titles = [
    copy.nameTitle,
    copy.roleTitle,
    copy.painsTitle,
    copy.helpTitle,
    copy.toneTitle,
    copy.lookTitle,
  ];
  return titles[step - 1] ?? copy.nameTitle;
}

function bodyFor(step: OnboardingStep, copy: ReturnType<typeof useOnboardingScreenCopy>) {
  const bodies = [
    copy.nameBody,
    copy.roleBody,
    copy.painsBody,
    copy.helpBody,
    copy.toneBody,
    copy.lookBody,
  ];
  return bodies[step - 1] ?? copy.nameBody;
}
