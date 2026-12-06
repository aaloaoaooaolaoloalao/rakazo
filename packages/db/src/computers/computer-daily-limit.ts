import { computerDailyLimitMessage } from "@rakazo/contracts";
import { dayWindow } from "@rakazo/core";
import { Prisma } from "../generated/prisma/client.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { runAsSystem } from "../database/row-security.js";

export const DEFAULT_COMPUTER_DAILY_LIMIT_MINUTES = 120;
export const DEFAULT_COMPUTER_DAILY_RESET_TZ = "Asia/Jerusalem";

/** Whole minutes of billed cloud-computer time allowed per user per day; 0 disables the cap. */
export function computerDailyLimitMinutes(): number {
  const raw = process.env.COMPUTER_DAILY_LIMIT_MINUTES?.trim();
  if (raw === undefined || raw === "") return DEFAULT_COMPUTER_DAILY_LIMIT_MINUTES;
  if (raw === "0") return 0;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : DEFAULT_COMPUTER_DAILY_LIMIT_MINUTES;
}

export function computerDailyResetTimezone(): string {
  const raw = process.env.COMPUTER_DAILY_RESET_TZ?.trim();
  return raw || DEFAULT_COMPUTER_DAILY_RESET_TZ;
}

/** Minutes from `now` until the next daily reset in the configured zone (ceil, at least 1). */
export function minutesUntilComputerDailyReset(
  now = new Date(),
  timeZone = computerDailyResetTimezone(),
): number {
  const { resetsAt } = dayWindow(now, timeZone);
  const leftMs = Math.max(0, resetsAt.getTime() - now.getTime());
  return Math.max(1, Math.ceil(leftMs / 60_000));
}

type UsageClient = Pick<PrismaClient, "$queryRaw" | "user">;

/**
 * Billed cloud-computer seconds the user accrued in `[windowStart, now)`, including open runs
 * clipped to `now`. Host and own-connection runs are excluded.
 */
export async function userComputerActiveSeconds(
  prisma: UsageClient,
  userId: string,
  windowStart: Date,
  now = new Date(),
): Promise<number> {
  const rows = await runAsSystem("per-user daily computer usage", () =>
    prisma.$queryRaw<Array<{ seconds: number | null }>>(Prisma.sql`
      SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (
        LEAST(COALESCE(r."endedAt", ${now}::timestamp(3)), ${now}::timestamp(3))
        - GREATEST(r."startedAt", ${windowStart}::timestamp(3))
      ))), 0)::float8 AS "seconds"
      FROM "computer_runs" AS r
      WHERE r."userId" = ${userId}
        AND r."kind" <> 'desktop'
        AND r."ownConnection" = false
        AND r."startedAt" < ${now}::timestamp(3)
        AND (r."endedAt" IS NULL OR r."endedAt" > ${windowStart}::timestamp(3))`),
  );
  const seconds = rows[0]?.seconds ?? 0;
  return Math.max(0, Math.round(seconds));
}

export type ComputerDailyLimitStatus =
  | { enabled: false }
  | {
      enabled: true;
      usedMs: number;
      limitMs: number;
      exceeded: boolean;
      minutesUntilReset: number;
      message: string;
    };

export async function computerDailyLimitStatus(
  prisma: UsageClient,
  userId: string,
  options?: { now?: Date; extraActiveMs?: number; locale?: string | null },
): Promise<ComputerDailyLimitStatus> {
  const limitMinutes = computerDailyLimitMinutes();
  if (limitMinutes <= 0) return { enabled: false };
  const now = options?.now ?? new Date();
  const timeZone = computerDailyResetTimezone();
  const { start } = dayWindow(now, timeZone);
  const usedMs =
    (await userComputerActiveSeconds(prisma, userId, start, now)) + (options?.extraActiveMs ?? 0);
  const limitMs = limitMinutes * 60_000;
  const minutesUntilReset = minutesUntilComputerDailyReset(now, timeZone);
  const locale =
    options?.locale ??
    (await prisma.user.findUnique({ where: { id: userId }, select: { locale: true } }))?.locale ??
    null;
  const message = computerDailyLimitMessage(minutesUntilReset, locale);
  return {
    enabled: true,
    usedMs,
    limitMs,
    exceeded: usedMs >= limitMs,
    minutesUntilReset,
    message,
  };
}