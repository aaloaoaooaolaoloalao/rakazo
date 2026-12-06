import type { SandboxProvider } from "@rakazo/adapter-kit";
import type { PrismaClient } from "@rakazo/db";
import { describe, expect, it, vi } from "vitest";
import { computerDailyLimitUsedUp } from "./computer-daily-limit.js";

describe("computerDailyLimitUsedUp", () => {
  it("ignores host computers", async () => {
    const prisma = {
      user: { findUnique: vi.fn() },
      $queryRaw: vi.fn(),
    };
    const deps = {
      prisma: prisma as unknown as PrismaClient,
      sandbox: {
        billsWhileRunning: () => false,
        describe: () => ({ id: "docker" }),
      } as unknown as SandboxProvider,
    };
    expect(await computerDailyLimitUsedUp(deps, { userId: "u", kind: "desktop" })).toEqual({
      enabled: false,
      blocked: false,
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});