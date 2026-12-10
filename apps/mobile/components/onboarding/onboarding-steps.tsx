import type { BotAvatarSet } from "@rakazo/contracts";
import type { newBotLook } from "@rakazo/core";
import { botLookState, botLookWithShape, newBotPreviewIdentity } from "@rakazo/core";
import { Pressable, Text, View } from "react-native";
import { hapticSelection } from "../../lib/native/haptics";
import { useMobileTokens } from "../../lib/native/native";
import {
  agentNameFor,
  useOnboardingLabels,
  useOnboardingScreenCopy,
} from "../../lib/onboarding/onboarding-copy";
import { painIcon, roleIcon, taskIcon, toneIcon } from "../../lib/onboarding/onboarding-icons";
import type { OnboardingAnswers, OnboardingRole } from "../../lib/onboarding/onboarding-options";
import {
  helpForRole,
  ONBOARDING_ROLES,
  ONBOARDING_TONES,
  otherShape,
  painsForRole,
} from "../../lib/onboarding/onboarding-options";
import type { OnboardingStep } from "../../lib/onboarding/onboarding-poses";
import { BotLookPicker } from "../bots/bot-look-picker";
import { SparkHeroAvatar } from "../bots/spark-morph-avatar";
import { OnboardingChoices, OnboardingField } from "./onboarding-choice";

type Look = ReturnType<typeof newBotLook>;
type SetAnswers = (
  next: OnboardingAnswers | ((current: OnboardingAnswers) => OnboardingAnswers),
) => void;

function toggle(list: readonly string[], id: string) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

/** The questions of one onboarding step. */
export function OnboardingStepBody({
  step,
  answers,
  look,
  shape,
  focusName,
  avatarSet,
  plainColor,
  onAnswers,
  onColor,
}: {
  step: OnboardingStep;
  answers: OnboardingAnswers;
  /** The preview look, its color already carrying the shape. */
  look: Look;
  shape: number;
  focusName: boolean;
  avatarSet: BotAvatarSet;
  plainColor: string;
  onAnswers: SetAnswers;
  onColor: (color: string) => void;
}) {
  const copy = useOnboardingScreenCopy(answers);
  const labels = useOnboardingLabels();
  switch (step) {
    case 1:
      return (
        <OnboardingField
          autoFocus={focusName}
          label={copy.nameTitle}
          placeholder={copy.nameTitle}
          value={answers.name}
          onChangeText={(name) => onAnswers((current) => ({ ...current, name }))}
        />
      );
    case 2:
      return (
        <>
          <OnboardingChoices
            grid
            ids={ONBOARDING_ROLES}
            label={(id) => labels.roles[id as OnboardingRole]}
            icon={roleIcon}
            selected={answers.role ? [answers.role] : []}
            multiple={false}
            onToggle={(id) =>
              onAnswers((current) =>
                current.role === id
                  ? current
                  : { ...current, role: id as OnboardingRole, pains: [], tasks: [] },
              )
            }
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
    case 3:
      return (
        <OnboardingChoices
          ids={painsForRole(answers.role)}
          label={(id) => labels.pains[id] ?? id}
          icon={painIcon}
          selected={answers.pains}
          multiple
          onToggle={(id) =>
            onAnswers((current) => ({ ...current, pains: toggle(current.pains, id) }))
          }
        />
      );
    case 4:
      return (
        <OnboardingChoices
          ids={helpForRole(answers.role)}
          label={(id) => labels.tasks[id] ?? id}
          icon={taskIcon}
          selected={answers.tasks}
          multiple
          onToggle={(id) =>
            onAnswers((current) => ({ ...current, tasks: toggle(current.tasks, id) }))
          }
        />
      );
    case 5:
      return (
        <OnboardingChoices
          ids={ONBOARDING_TONES}
          label={(id) => labels.tones[id as keyof typeof labels.tones]}
          detail={(id) => labels.toneSamples[id as keyof typeof labels.toneSamples]}
          icon={toneIcon}
          selected={[answers.tone]}
          multiple={false}
          onToggle={(id) =>
            onAnswers((current) => ({ ...current, tone: id as OnboardingAnswers["tone"] }))
          }
        />
      );
    case 6:
      return (
        <AgentStep
          answers={answers}
          look={look}
          shape={shape}
          avatarSet={avatarSet}
          plainColor={plainColor}
          onAnswers={onAnswers}
          onColor={onColor}
        />
      );
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function AgentStep({
  answers,
  look,
  shape,
  avatarSet,
  plainColor,
  onAnswers,
  onColor,
}: {
  answers: OnboardingAnswers;
  look: Look;
  shape: number;
  avatarSet: BotAvatarSet;
  plainColor: string;
  onAnswers: SetAnswers;
  onColor: (color: string) => void;
}) {
  const tokens = useMobileTokens();
  const copy = useOnboardingScreenCopy(answers);
  const identity = newBotPreviewIdentity(avatarSet, look);
  const shownName = agentNameFor(answers);
  const pickShape = (next: number) => onAnswers((current) => ({ ...current, shape: next }));
  return (
    <View>
      <View style={{ alignItems: "center", marginTop: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.shuffleShape}
          onPress={() => {
            hapticSelection();
            pickShape(otherShape(shape));
          }}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
          <SparkHeroAvatar color={look.color} identity={identity} size={112} />
        </Pressable>
        <Text
          style={{
            color: tokens.foreground,
            fontSize: 20,
            fontWeight: "600",
            marginTop: 10,
            textAlign: "center",
          }}
        >
          {shownName}
        </Text>
      </View>
      <OnboardingField
        label={copy.agentNameLabel}
        placeholder={shownName}
        value={answers.agentName}
        onChangeText={(agentName) => onAnswers((current) => ({ ...current, agentName }))}
      />
      <View style={{ marginTop: 20 }}>
        <BotLookPicker
          value={botLookWithShape(plainColor, shape)}
          identity={identity}
          avatarSet={avatarSet}
          onChange={(value) => {
            const picked = botLookState(value);
            if (picked.shapeIndex !== null && picked.shapeIndex !== shape)
              pickShape(picked.shapeIndex);
            if (picked.color.toLowerCase() !== plainColor.toLowerCase()) onColor(picked.color);
          }}
        />
      </View>
    </View>
  );
}
