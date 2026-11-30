import type { Href } from "expo-router";
import { explicitSignInRoute } from "../auth/auth-routing";
import type { OnboardingDraftPhase } from "./onboarding-draft";

/** Where a signed-out launch goes. Finished questions wait on sign-in; everything else resumes. */
export function signedOutOnboardingHref(input: {
  spark: boolean;
  returning: boolean;
  phase: OnboardingDraftPhase | null;
}): Href {
  if (input.phase === "questions") return "/onboarding";
  if (input.phase === "awaiting-auth") {
    return input.returning ? explicitSignInRoute : "/sign-in";
  }
  if (!input.spark || input.returning) {
    return input.returning ? explicitSignInRoute : "/sign-in";
  }
  return "/onboarding";
}

/** After a successful sign-in, unfinished local answers continue. Otherwise the app opens. */
export function hrefAfterAuth(input: { spark: boolean; hasDraft: boolean }): Href {
  if (input.spark && input.hasDraft) return "/onboarding";
  return "/";
}
