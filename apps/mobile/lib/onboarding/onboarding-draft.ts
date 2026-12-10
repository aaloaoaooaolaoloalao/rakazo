import * as SecureStore from "expo-secure-store";
import type { OnboardingAnswers, OnboardingRole, OnboardingTone } from "./onboarding-options";
import { EMPTY_ONBOARDING_ANSWERS, ONBOARDING_ROLES, ONBOARDING_TONES } from "./onboarding-options";
import type { OnboardingStep } from "./onboarding-poses";

const KEY = "spark.onboarding.draft";

export type OnboardingDraftPhase = "questions" | "awaiting-auth";

export type OnboardingDraft = {
  step: OnboardingStep;
  phase: OnboardingDraftPhase;
  answers: OnboardingAnswers;
  /** Palette color, without a shape suffix. */
  color: string;
  lookId: string;
  identity: string;
};

function isRole(value: unknown): value is OnboardingRole {
  return typeof value === "string" && (ONBOARDING_ROLES as readonly string[]).includes(value);
}

function isTone(value: unknown): value is OnboardingTone {
  return typeof value === "string" && (ONBOARDING_TONES as readonly string[]).includes(value);
}

function isStep(value: unknown): value is OnboardingStep {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 6;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}

/** Restores a draft written by this app. Anything else is ignored. */
export function parseOnboardingDraft(raw: string | null): OnboardingDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<OnboardingDraft> | null;
    if (!value || typeof value !== "object") return null;
    if (!isStep(value.step)) return null;
    if (value.phase !== "questions" && value.phase !== "awaiting-auth") return null;
    if (typeof value.color !== "string" || !value.color) return null;
    if (typeof value.lookId !== "string" || !value.lookId) return null;
    if (typeof value.identity !== "string" || !value.identity) return null;
    const answers = value.answers;
    if (!answers || typeof answers !== "object") return null;
    const role = answers.role === null || isRole(answers.role) ? (answers.role ?? null) : null;
    const tone = isTone(answers.tone) ? answers.tone : "friendly";
    return {
      step: value.step,
      phase: value.phase,
      color: value.color,
      lookId: value.lookId,
      identity: value.identity,
      answers: {
        ...EMPTY_ONBOARDING_ANSWERS,
        name: typeof answers.name === "string" ? answers.name : "",
        role,
        roleOther: typeof answers.roleOther === "string" ? answers.roleOther : "",
        pains: stringList(answers.pains),
        tools: stringList(answers.tools),
        tasks: stringList(answers.tasks),
        taskOther: typeof answers.taskOther === "string" ? answers.taskOther : "",
        agentName: typeof answers.agentName === "string" ? answers.agentName : "",
        tone,
        shape:
          typeof answers.shape === "number" && Number.isInteger(answers.shape) && answers.shape >= 0
            ? answers.shape
            : null,
      },
    };
  } catch {
    return null;
  }
}

export async function loadOnboardingDraft(): Promise<OnboardingDraft | null> {
  try {
    return parseOnboardingDraft(await SecureStore.getItemAsync(KEY));
  } catch {
    return null;
  }
}

export async function saveOnboardingDraft(draft: OnboardingDraft): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify(draft));
  } catch {
    // The screen still holds the answers. The next launch may start again.
  }
}

export async function clearOnboardingDraft(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Creation already finished or was skipped. A leftover draft can be discarded later.
  }
}
