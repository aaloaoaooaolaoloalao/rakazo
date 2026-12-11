import { describe, expect, it } from "vitest";
import {
  helpForRole,
  ONBOARDING_ROLES,
  onboardingSuggestions,
  otherShape,
  painsForRole,
  shapeForAnswers,
  suggestedAgentName,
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

  it("offers one help list per role and suggests a shape from it", () => {
    for (const role of ONBOARDING_ROLES) {
      expect(helpForRole(role).length).toBeGreaterThanOrEqual(4);
    }
    expect(shapeForAnswers("developer", ["triage-bugs"])).not.toBe(
      shapeForAnswers("student", ["deadline-watch"]),
    );
  });

  it("shuffles to a different shape every time", () => {
    for (const roll of [0, 0.5, 0.999]) {
      for (const current of [0, 7, 13]) {
        const next = otherShape(current, () => roll);
        expect(next).not.toBe(current);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(14);
      }
    }
  });

  it("keeps a Hebrew name in one left-to-right run", () => {
    const named = suggestedAgentName("אלון");
    expect(named.startsWith("\u2066")).toBe(true);
    expect(named).toContain("אלון's agent");
    expect(suggestedAgentName("  ")).toBe("Agent");
  });
});
