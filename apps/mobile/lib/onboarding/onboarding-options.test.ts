import { describe, expect, it } from "vitest";
import {
  helpForRole,
  ONBOARDING_ROLES,
  onboardingSuggestions,
  painsForRole,
  shapeForAnswers,
  suggestedAgentName,
  toneForHelp,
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

  it("offers one help list per role and derives tone and shape from it", () => {
    for (const role of ONBOARDING_ROLES) {
      expect(helpForRole(role).length).toBeGreaterThanOrEqual(4);
    }
    expect(toneForHelp(["one"])).toBe("short");
    expect(toneForHelp(["one", "two"])).toBe("friendly");
    expect(toneForHelp(["one", "two", "three", "four"])).toBe("detailed");
    expect(shapeForAnswers("developer", ["triage-bugs"])).not.toBe(
      shapeForAnswers("student", ["deadline-watch"]),
    );
  });

  it("keeps a Hebrew name in one left-to-right run", () => {
    const named = suggestedAgentName("אלון");
    expect(named.startsWith("\u2066")).toBe(true);
    expect(named).toContain("אלון's agent");
    expect(suggestedAgentName("  ")).toBe("Agent");
  });
});
