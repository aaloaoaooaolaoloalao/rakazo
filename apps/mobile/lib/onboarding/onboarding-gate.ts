import type { Href } from "expo-router";
import { explicitSignInRoute } from "../auth/auth-routing";
import type { OnboardingDraftPhase } from "./onboarding-draft";
import { clearOnboardingDraft } from "./onboarding-draft";
import { clearOnboardingSeen } from "./onboarding-seen";

/** Where a signed-out launch goes. Finished questions wait on sign-in; Spark opens onboarding. */
export function signedOutOnboardingHref(input: {
  spark: boolean;
  returning: boolean;
  phase: OnboardingDraftPhase | null;
}): Href {
  if (input.phase === "questions") return "/onboarding";
  if (input.phase === "awaiting-auth") {
    return input.returning ? explicitSignInRoute : "/sign-in";
  }
  if (!input.spark) {
    return input.returning ? explicitSignInRoute : "/sign-in";
  }
  return "/onboarding";
}

/** Clears local progress so a Spark sign-out lands on onboarding, not sign-in. */
export async function sparkSignOutDestination(returning: boolean): Promise<Href> {
  await clearOnboardingDraft();
  return signedOutOnboardingHref({ spark: true, returning, phase: null });
}

/** Developer replay: drop the saved answers and the account's finished mark. */
export async function reopenOnboarding(userId?: string): Promise<void> {
  await clearOnboardingDraft();
  if (userId) await clearOnboardingSeen(userId);
}

/** After a successful sign-in, unfinished local answers continue. Otherwise the app opens. */
export function hrefAfterAuth(input: { spark: boolean; hasDraft: boolean }): Href {
  if (input.spark && input.hasDraft) return "/onboarding";
  return "/";
}
