import { useLingui } from "@lingui/react/macro";
import { useTimeout } from "@rakazo/chat-ui/hooks";
import type { BotAvatarSet } from "@rakazo/contracts";
import { resolveBotAvatarSet } from "@rakazo/contracts";
import {
  botLookWithShape,
  newBotLook,
  newBotLookInput,
  newBotPreviewIdentity,
  newClientId,
} from "@rakazo/core";
import { botColors } from "@rakazo/ui-tokens";
import type { Href } from "expo-router";
import { Stack, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { BotLookPicker } from "../components/bots/bot-look-picker";
import { SparkHeroAvatar } from "../components/bots/spark-morph-avatar";
import { OnboardingChoices, OnboardingField } from "../components/onboarding/onboarding-choice";
import {
  OnboardingContinue,
  OnboardingProgress,
  OnboardingScreenMotion,
  OnboardingTitleBlock,
  OnboardingTopBar,
} from "../components/onboarding/onboarding-chrome";
import { OnboardingStage } from "../components/onboarding/onboarding-stage";
import { errorText } from "../lib/api/user-error";
import { createInboxBot } from "../lib/inbox/create-inbox-bot";
import { hapticSuccess } from "../lib/native/haptics";
import { useMobileTokens } from "../lib/native/native";
import { registerPushToken } from "../lib/notifications/push";
import {
  agentNameFor,
  useOnboardingLabels,
  useOnboardingScreenCopy,
  useOpeningMessage,
} from "../lib/onboarding/onboarding-copy";
import type { OnboardingAnswers, OnboardingRole } from "../lib/onboarding/onboarding-options";
import {
  EMPTY_ONBOARDING_ANSWERS,
  keptIds,
  onboardingSuggestions,
  painsForRole,
  suggestedAgentName,
  toolsForRole,
} from "../lib/onboarding/onboarding-options";
import type { OnboardingStep } from "../lib/onboarding/onboarding-poses";
import { isStoryStep, stageKindFor } from "../lib/onboarding/onboarding-poses";
import { markOnboardingSeen } from "../lib/onboarding/onboarding-seen";
import { accountRpcQuery, rpcQuery, useSave } from "../lib/query/query";
import { useScreenQuery } from "../lib/query/screen-query";
import { sparkProductEnabled } from "../lib/spark/product";
import { sparkScreen } from "../lib/spark/spark-screen";

const BLOB_SHAPE = 5;

type Look = ReturnType<typeof newBotLook>;

function toggle(list: string[], id: string, multiple: boolean) {
  if (!multiple) return [id];
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export default function OnboardingRoute() {
  return sparkScreen(sparkProductEnabled(), <Onboarding />);
}

function Onboarding() {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const router = useRouter();
  const me = useScreenQuery(accountRpcQuery("me"));
  const bots = useScreenQuery(rpcQuery("bots/list"), { onForeground: false });
  const [answers, setAnswers] = useState<OnboardingAnswers>(EMPTY_ONBOARDING_ANSWERS);
  const [step, setStep] = useState<OnboardingStep>(1);
  const [forward, setForward] = useState(true);
  const [width, setWidth] = useState(0);
  const [creating, setCreating] = useState<"idle" | "building" | "ready">("idle");
  const [look, setLook] = useState<Look>(() => {
    const fresh = newBotLook();
    return { ...fresh, color: botLookWithShape(botColors[4], BLOB_SHAPE) };
  });
  const created = useRef(false);
  const chat = useRef<Href | null>(null);
  const avatarSet: BotAvatarSet = me.data ? resolveBotAvatarSet(me.data.botAvatarSet) : "organic";
  const copy = useOnboardingScreenCopy(answers);
  const labels = useOnboardingLabels();
  const opening = useOpeningMessage(answers);
  const suggestions = onboardingSuggestions(answers);
  const kind = stageKindFor(step, creating);

  useEffect(() => {
    if (created.current || !me.data?.userId || !bots.data?.length) return;
    void markOnboardingSeen(me.data.userId).then(() => router.replace("/"));
  }, [bots.data, me.data, router]);

  useTimeout(
    () => {
      setForward(true);
      setStep(9);
    },
    creating === "ready" && step === 8 ? 900 : null,
    creating,
  );

  const creation = useSave({
    save: async (
      input: { name: string; color: string; id?: string; avatarFamily?: number },
      send,
    ) => {
      const outcome = await createInboxBot({
        input,
        send,
        openChat: (href) => {
          chat.current = href;
        },
      });
      if (outcome === "created" && input.id) {
        await send("threads/send", {
          botId: input.id,
          clientNonce: newClientId(),
          text: opening,
        });
      }
      return outcome;
    },
    onSaved: (outcome) => {
      if (outcome === "created") {
        created.current = true;
        setCreating("ready");
        hapticSuccess();
        return;
      }
      setCreating("idle");
      if (me.data?.userId) void markOnboardingSeen(me.data.userId);
      router.replace("/");
    },
    onFailed: () => setCreating("idle"),
  });

  function go(next: OnboardingStep, isForward: boolean) {
    if (isForward && next === 7) {
      setAnswers((current) =>
        current.agentName.trim()
          ? current
          : { ...current, agentName: suggestedAgentName(current.name) },
      );
    }
    setForward(isForward);
    setStep(next);
  }

  function skip() {
    if (step === 9) {
      void finish(false);
      return;
    }
    if (step < 9) go((step + 1) as OnboardingStep, true);
  }

  function next() {
    if (step === 8) {
      if (created.current) {
        go(9, true);
        return;
      }
      setCreating("building");
      creation.run({
        name: agentNameFor(answers),
        ...newBotLookInput(avatarSet, look),
        id: look.id,
      });
      return;
    }
    if (step === 9) {
      void finish(true);
      return;
    }
    if (step < 9) go((step + 1) as OnboardingStep, true);
  }

  async function finish(allow: boolean) {
    if (allow) await registerPushToken();
    if (me.data?.userId) await markOnboardingSeen(me.data.userId);
    router.replace(chat.current ?? "/");
  }

  const ready = canContinue(step, answers);
  const showSkip = step !== 1 && step !== 8;
  const continueLabel =
    step === 1
      ? copy.start
      : step === 8
        ? creation.pending
          ? copy.creating
          : copy.create
        : step === 9
          ? copy.allow
          : copy.continue;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: tokens.background }}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Stack.Screen options={{ headerShown: false, gestureEnabled: step === 1 }} />
      <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 16 }}>
        <OnboardingProgress step={step} />
        <OnboardingTopBar
          showBack={step > 1}
          showSkip={showSkip}
          backLabel={copy.back}
          skipLabel={step === 9 ? copy.later : copy.skip}
          onBack={() => go(Math.max(1, step - 1) as OnboardingStep, false)}
          onSkip={skip}
        />
        {width > 0 ? (
          <OnboardingStage kind={kind} celebrate={kind === "celebrate"} width={width - 48} />
        ) : null}
        <OnboardingScreenMotion stepKey={step} forward={forward}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            <OnboardingTitleBlock title={titleFor(step, copy)} body={bodyFor(step, copy)} />
            <StepBody
              step={step}
              answers={answers}
              suggestions={suggestions}
              labels={labels}
              look={look}
              avatarSet={avatarSet}
              agentName={agentNameFor(answers)}
              error={creation.error ? errorText(creation.error, t`Could not create agent`) : null}
              onAnswers={setAnswers}
              onLook={setLook}
            />
          </ScrollView>
        </OnboardingScreenMotion>
        <OnboardingContinue
          label={continueLabel}
          disabled={!ready}
          busy={creation.pending}
          wait={isStoryStep(step)}
          stepKey={step}
          onPress={next}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function canContinue(step: OnboardingStep, answers: OnboardingAnswers) {
  switch (step) {
    case 1:
    case 8:
    case 9:
      return true;
    case 2:
      return answers.name.trim().length > 0;
    case 3:
      return (
        answers.role !== null && (answers.role !== "other" || answers.roleOther.trim().length > 0)
      );
    case 4:
      return answers.pains.length > 0;
    case 5:
      return answers.tools.length > 0;
    case 6:
      return answers.tasks.length > 0 || answers.taskOther.trim().length > 0;
    case 7:
      return agentNameFor(answers).trim().length > 0;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function titleFor(step: OnboardingStep, copy: ReturnType<typeof useOnboardingScreenCopy>) {
  switch (step) {
    case 1:
      return copy.welcomeTitle;
    case 2:
      return copy.nameTitle;
    case 3:
      return copy.roleTitle;
    case 4:
      return copy.painTitle;
    case 5:
      return copy.toolsTitle;
    case 6:
      return copy.tasksTitle;
    case 7:
      return copy.lookTitle;
    case 8:
      return copy.summaryTitle;
    case 9:
      return copy.notifyTitle;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function bodyFor(step: OnboardingStep, copy: ReturnType<typeof useOnboardingScreenCopy>) {
  switch (step) {
    case 1:
      return copy.welcomeBody;
    case 2:
      return copy.nameBody;
    case 3:
      return copy.roleBody;
    case 4:
      return copy.painBody;
    case 5:
      return copy.toolsBody;
    case 6:
      return copy.tasksBody;
    case 7:
      return copy.lookBody;
    case 8:
      return copy.summaryBody;
    case 9:
      return copy.notifyBody;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function StepBody({
  step,
  answers,
  suggestions,
  labels,
  look,
  avatarSet,
  agentName,
  error,
  onAnswers,
  onLook,
}: {
  step: OnboardingStep;
  answers: OnboardingAnswers;
  suggestions: string[];
  labels: ReturnType<typeof useOnboardingLabels>;
  look: Look;
  avatarSet: BotAvatarSet;
  agentName: string;
  error: string | null;
  onAnswers: (
    next: OnboardingAnswers | ((current: OnboardingAnswers) => OnboardingAnswers),
  ) => void;
  onLook: (next: Look | ((current: Look) => Look)) => void;
}) {
  const copy = useOnboardingScreenCopy(answers);
  const tokens = useMobileTokens();
  const identity = newBotPreviewIdentity(avatarSet, look);
  if (step === 2) {
    return (
      <OnboardingField
        autoFocus
        label={copy.nameTitle}
        placeholder={copy.nameTitle}
        value={answers.name}
        onChangeText={(name) => onAnswers((current) => ({ ...current, name }))}
      />
    );
  }
  if (step === 3) {
    return (
      <>
        <OnboardingChoices
          ids={Object.keys(labels.roles)}
          label={(id) => labels.roles[id as OnboardingRole]}
          selected={answers.role ? [answers.role] : []}
          multiple={false}
          onToggle={(id) => {
            const role = id as OnboardingRole;
            onAnswers((current) => ({
              ...current,
              role,
              pains: keptIds(current.pains, painsForRole(role)),
              tools: keptIds(current.tools, toolsForRole(role)),
              tasks: [],
            }));
          }}
        />
        {answers.role === "other" ? (
          <OnboardingField
            label={copy.otherPlaceholder}
            placeholder={copy.otherPlaceholder}
            value={answers.roleOther}
            onChangeText={(roleOther) => onAnswers((current) => ({ ...current, roleOther }))}
          />
        ) : null}
      </>
    );
  }
  if (step === 4) {
    return (
      <OnboardingChoices
        ids={painsForRole(answers.role)}
        label={(id) => labels.pains[id] ?? id}
        selected={answers.pains}
        multiple
        onToggle={(id) =>
          onAnswers((current) => ({ ...current, pains: toggle(current.pains, id, true) }))
        }
      />
    );
  }
  if (step === 5) {
    return (
      <OnboardingChoices
        ids={toolsForRole(answers.role)}
        label={(id) => labels.tools[id] ?? id}
        selected={answers.tools}
        multiple
        onToggle={(id) =>
          onAnswers((current) => ({ ...current, tools: toggle(current.tools, id, true) }))
        }
      />
    );
  }
  if (step === 6) {
    return (
      <>
        <OnboardingChoices
          ids={suggestions}
          label={(id) => labels.tasks[id] ?? id}
          selected={answers.tasks}
          multiple
          onToggle={(id) =>
            onAnswers((current) => ({ ...current, tasks: toggle(current.tasks, id, true) }))
          }
        />
        <OnboardingField
          label={copy.taskPlaceholder}
          placeholder={copy.taskPlaceholder}
          value={answers.taskOther}
          onChangeText={(taskOther) => onAnswers((current) => ({ ...current, taskOther }))}
        />
      </>
    );
  }
  if (step === 7) {
    return (
      <>
        <View style={{ alignItems: "center", marginTop: 8 }}>
          <SparkHeroAvatar color={look.color} identity={identity} size={120} />
        </View>
        <OnboardingField
          label={copy.agentNameLabel}
          placeholder={copy.agentNameLabel}
          value={answers.agentName}
          onChangeText={(agentName) => onAnswers((current) => ({ ...current, agentName }))}
        />
        <OnboardingChoices
          ids={["short", "friendly", "detailed"]}
          label={(id) => labels.tones[id as "short" | "friendly" | "detailed"]}
          selected={[answers.tone]}
          multiple={false}
          onToggle={(id) =>
            onAnswers((current) => ({
              ...current,
              tone: id as OnboardingAnswers["tone"],
            }))
          }
        />
        <View style={{ marginTop: 20 }}>
          <BotLookPicker
            value={look.color}
            identity={identity}
            avatarSet={avatarSet}
            onChange={(color, picked) =>
              onLook((current) => ({ ...current, color, identity: picked ?? current.identity }))
            }
          />
        </View>
      </>
    );
  }
  if (step === 8) {
    const role = answers.role ? labels.roles[answers.role] : "";
    const work = [
      ...answers.tasks.map((id) => labels.tasks[id]).filter(Boolean),
      answers.taskOther.trim(),
    ].filter(Boolean);
    return (
      <View
        style={{
          marginTop: 20,
          borderRadius: 18,
          padding: 16,
          backgroundColor: tokens.card,
          alignItems: "center",
        }}
      >
        <SparkHeroAvatar color={look.color} identity={identity} size={88} />
        <Text style={{ color: tokens.foreground, fontSize: 22, fontWeight: "600", marginTop: 12 }}>
          {agentName}
        </Text>
        {role ? (
          <Text style={{ color: tokens.mutedForeground, fontSize: 16, marginTop: 4 }}>{role}</Text>
        ) : null}
        {work.map((line) => (
          <Text
            key={line}
            style={{ color: tokens.foreground, fontSize: 16, marginTop: 8, textAlign: "center" }}
          >
            {line}
          </Text>
        ))}
        {error ? (
          <Text accessibilityRole="alert" style={{ color: tokens.destructive, marginTop: 12 }}>
            {error}
          </Text>
        ) : null}
      </View>
    );
  }
  return null;
}
