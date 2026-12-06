import type { ComputerRef, SandboxProvider } from "@rakazo/adapter-kit";
import type { ComputerDailyLimitStatus, PrismaClient } from "@rakazo/db";
import { computerDailyLimitStatus } from "@rakazo/db";
import { sandboxKindCapabilities } from "./sandbox-kind-capabilities.js";
import { sandboxHourlyCostMicros } from "./sandbox-allowance.js";

type DailyLimitDeps = { prisma: PrismaClient; sandbox: SandboxProvider };

export type ComputerDailyLimitGate =
  | { enabled: false; blocked: false }
  | (Extract<ComputerDailyLimitStatus, { enabled: true }> & { blocked: boolean });

function countsTowardDailyLimit(
  sandbox: SandboxProvider,
  computer: Pick<ComputerRef, "kind" | "ownConnection">,
): boolean {
  if (sandboxKindCapabilities(computer.kind).runsOnUserMachine) return false;
  return sandboxHourlyCostMicros(sandbox, computer) > 0;
}

/** Whether this user's daily cap is spent, optionally including an in-flight running stretch. */
export async function computerDailyLimitUsedUp(
  deps: DailyLimitDeps,
  computer: { userId: string; kind: string; ownConnection?: boolean },
  extraActiveMs = 0,
): Promise<ComputerDailyLimitGate> {
  if (!countsTowardDailyLimit(deps.sandbox, computer)) {
    return { enabled: false, blocked: false };
  }
  const status = await computerDailyLimitStatus(deps.prisma, computer.userId, { extraActiveMs });
  if (!status.enabled) return { enabled: false, blocked: false };
  return { ...status, blocked: status.exceeded };
}