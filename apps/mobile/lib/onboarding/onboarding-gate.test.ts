import { describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({
  router: { dismissTo: vi.fn(), replace: vi.fn() },
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

import { explicitSignInRoute } from "../auth/auth-routing";
import { parseOnboardingDraft } from "./onboarding-draft";
import { hrefAfterAuth, signedOutOnboardingHref } from "./onboarding-gate";
import { EMPTY_ONBOARDING_ANSWERS } from "./onboarding-options";

describe("onboarding gate", () => {
  it("sends a new signed-out open into onboarding", () => {
    expect(signedOutOnboardingHref({ spark: true, returning: false, phase: null })).toBe(
      "/onboarding",
    );
  });

  it("sends Spark to onboarding even when this device signed in before", () => {
    expect(signedOutOnboardingHref({ spark: true, returning: true, phase: null })).toBe(
      "/onboarding",
    );
    expect(signedOutOnboardingHref({ spark: false, returning: true, phase: null })).toEqual(
      explicitSignInRoute,
    );
  });

  it("resumes questions and waits on sign-in once they are done", () => {
    expect(signedOutOnboardingHref({ spark: true, returning: false, phase: "questions" })).toBe(
      "/onboarding",
    );
    expect(signedOutOnboardingHref({ spark: true, returning: false, phase: "awaiting-auth" })).toBe(
      "/sign-in",
    );
  });

  it("returns to onboarding after sign-in only when answers are still on the device", () => {
    expect(hrefAfterAuth({ spark: true, hasDraft: true })).toBe("/onboarding");
    expect(hrefAfterAuth({ spark: true, hasDraft: false })).toBe("/");
    expect(hrefAfterAuth({ spark: false, hasDraft: true })).toBe("/");
  });
});

describe("onboarding draft", () => {
  it("reads a saved draft and ignores a broken one", () => {
    const raw = JSON.stringify({
      step: 2,
      phase: "questions",
      color: "#111111",
      lookId: "look-1",
      identity: "body-1",
      answers: { ...EMPTY_ONBOARDING_ANSWERS, name: "אלון", role: "developer" },
    });
    expect(parseOnboardingDraft(raw)?.answers.name).toBe("אלון");
    expect(parseOnboardingDraft("{")).toBeNull();
    expect(parseOnboardingDraft(null)).toBeNull();
  });
});
