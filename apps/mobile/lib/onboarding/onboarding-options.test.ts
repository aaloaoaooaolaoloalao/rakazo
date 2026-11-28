import { describe, expect, it } from "vitest";
import {
  ONBOARDING_ROLES,
  onboardingSuggestions,
  painsForRole,
  toolsForRole,
} from "./onboarding-options";

describe("onboarding options", () => {
  it("gives every role a pain list and a tool list", () => {
    for (const role of ONBOARDING_ROLES) {
      expect(painsForRole(role).length).toBeGreaterThanOrEqual(4);
      expect(toolsForRole(role).length).toBeGreaterThanOrEqual(4);
    }
  });

  it("changes suggestions when the answers change", () => {
    const email = onboardingSuggestions({
      role: "developer",
      pains: ["emails"],
      tools: ["gmail"],
    });
    const bugs = onboardingSuggestions({
      role: "developer",
      pains: ["bugs"],
      tools: ["github"],
    });
    expect(email).toContain("summarize-email");
    expect(email).not.toEqual(bugs);
    expect(bugs).toContain("triage-bugs");
    expect(bugs).not.toContain("summarize-email");

    const owner = onboardingSuggestions({
      role: "owner",
      pains: ["quotes"],
      tools: [],
    });
    expect(owner).toContain("prepare-quotes");
    expect(owner).not.toEqual(email);
  });
});
