import { computerDailyLimitMessage } from "@rakazo/contracts";
import { dayWindow } from "@rakazo/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computerDailyLimitMinutes,
  computerDailyResetTimezone,
  minutesUntilComputerDailyReset,
} from "./computer-daily-limit.js";

describe("computer daily limit config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to 120 minutes and Asia/Jerusalem", () => {
    vi.stubEnv("COMPUTER_DAILY_LIMIT_MINUTES", undefined);
    vi.stubEnv("COMPUTER_DAILY_RESET_TZ", undefined);
    expect(computerDailyLimitMinutes()).toBe(120);
    expect(computerDailyResetTimezone()).toBe("Asia/Jerusalem");
  });

  it("treats 0 as disabled", () => {
    vi.stubEnv("COMPUTER_DAILY_LIMIT_MINUTES", "0");
    expect(computerDailyLimitMinutes()).toBe(0);
  });
});

describe("daily reset window", () => {
  it("resets at midnight Asia/Jerusalem", () => {
    const now = new Date("2026-10-27T01:30:00.000Z");
    const window = dayWindow(now, "Asia/Jerusalem");
    expect(window.start.toISOString()).toBe("2026-10-26T22:00:00.000Z");
    expect(minutesUntilComputerDailyReset(now, "Asia/Jerusalem")).toBe(
      Math.ceil((window.resetsAt.getTime() - now.getTime()) / 60_000),
    );
  });

  it("never reports fewer than one minute until reset", () => {
    const now = new Date("2026-10-27T21:59:45.000Z");
    const { resetsAt } = dayWindow(now, "Asia/Jerusalem");
    expect(resetsAt.getTime() - now.getTime()).toBeLessThan(60_000);
    expect(minutesUntilComputerDailyReset(now, "Asia/Jerusalem")).toBe(1);
  });
});

describe("computerDailyLimitMessage", () => {
  it("formats English and Hebrew", () => {
    expect(computerDailyLimitMessage(90, "en")).toBe(
      "Your computer isn't available right now, please try again in 90 minutes",
    );
    expect(computerDailyLimitMessage(90, "he")).toBe(
      "המחשב שלך לא זמין כעת, אנא נסה שוב בעוד 90 דקות",
    );
  });
});