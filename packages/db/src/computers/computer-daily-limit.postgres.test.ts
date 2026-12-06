import { randomUUID } from "node:crypto";
import { computerDailyLimitMessage } from "@rakazo/contracts";
import { dayWindow } from "@rakazo/core";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  asSystem,
  computerDailyLimitStatus,
  createDb,
  minutesUntilComputerDailyReset,
  userComputerActiveSeconds,
} from "@rakazo/db";

const url = process.env.DATABASE_URL;
const describePostgres = process.env.VERIFY_DATABASE === "1" && url ? describe : describe.skip;

describePostgres("computer daily limit (PostgreSQL)", () => {
  const stamp = randomUUID();
  let db: ReturnType<typeof createDb>;
  let userId: string;

  beforeAll(() => {
    db = createDb(url!);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await asSystem(db.prisma).computerRun.deleteMany({ where: { userId } });
    await asSystem(db.prisma).computer.deleteMany({ where: { userId } });
    await asSystem(db.prisma).space.deleteMany({ where: { id: userId } });
    await asSystem(db.prisma).organization.deleteMany({ where: { id: userId } });
    await asSystem(db.prisma).user.deleteMany({ where: { id: userId } });
  });

  afterAll(async () => {
    if (db) {
      await db.prisma.$disconnect();
      await db.pool.end();
    }
  });

  async function seedOwner(locale: string | null = "en") {
    userId = `${stamp}-user`;
    await asSystem(db.prisma).user.create({
      data: { id: userId, name: "Daily", email: `${userId}@example.test`, emailVerified: false, locale },
    });
    await asSystem(db.prisma).organization.create({
      data: { id: userId, name: "Daily Org", slug: userId, createdAt: new Date() },
    });
    await asSystem(db.prisma).space.create({ data: { id: userId, organizationId: userId, name: "Daily" } });
    await asSystem(db.prisma).computer.create({
      data: { id: userId, spaceId: userId, userId, scopeKey: userId, homeKey: userId, kind: "e2b" },
    });
  }

  it("accumulates only running stretches inside the current window", async () => {
    vi.stubEnv("COMPUTER_DAILY_LIMIT_MINUTES", "120");
    vi.stubEnv("COMPUTER_DAILY_RESET_TZ", "UTC");
    await seedOwner();
    const now = new Date("2026-03-10T12:00:00.000Z");
    const { start } = dayWindow(now, "UTC");
    await asSystem(db.prisma).computerRun.createMany({
      data: [
        {
          computerId: userId,
          spaceId: userId,
          userId,
          kind: "e2b",
          startedAt: new Date(start.getTime() + 30 * 60_000),
          endedAt: new Date(start.getTime() + 90 * 60_000),
        },
        {
          computerId: userId,
          spaceId: userId,
          userId,
          kind: "desktop",
          startedAt: new Date(start.getTime() + 30 * 60_000),
          endedAt: new Date(start.getTime() + 4 * 60 * 60_000),
        },
        {
          computerId: userId,
          spaceId: userId,
          userId,
          kind: "e2b",
          ownConnection: true,
          startedAt: new Date(start.getTime() + 30 * 60_000),
          endedAt: new Date(start.getTime() + 4 * 60 * 60_000),
        },
      ],
    });
    expect(await userComputerActiveSeconds(db.prisma, userId, start, now)).toBe(60 * 60);
  });

  it("starts a fresh window after Jerusalem midnight", async () => {
    vi.stubEnv("COMPUTER_DAILY_LIMIT_MINUTES", "120");
    vi.stubEnv("COMPUTER_DAILY_RESET_TZ", "Asia/Jerusalem");
    await seedOwner();
    const beforeReset = new Date("2026-10-27T21:00:00.000Z");
    const afterReset = new Date("2026-10-27T22:30:00.000Z");
    const windowStart = dayWindow(beforeReset, "Asia/Jerusalem").start;
    await asSystem(db.prisma).computerRun.create({
      data: {
        computerId: userId,
        spaceId: userId,
        userId,
        kind: "e2b",
        startedAt: new Date(windowStart.getTime() + 60 * 60_000),
        endedAt: new Date(windowStart.getTime() + 4 * 60 * 60_000),
      },
    });
    const previous = await computerDailyLimitStatus(db.prisma, userId, { now: beforeReset });
    const next = await computerDailyLimitStatus(db.prisma, userId, { now: afterReset });
    expect(previous.enabled && previous.exceeded).toBe(true);
    expect(next.enabled && next.exceeded).toBe(false);
  });

  it("blocks starts with the minutes left until reset", async () => {
    vi.stubEnv("COMPUTER_DAILY_LIMIT_MINUTES", "60");
    vi.stubEnv("COMPUTER_DAILY_RESET_TZ", "Asia/Jerusalem");
    await seedOwner("he");
    const now = new Date("2026-10-27T01:30:00.000Z");
    const { start } = dayWindow(now, "Asia/Jerusalem");
    await asSystem(db.prisma).computerRun.create({
      data: {
        computerId: userId,
        spaceId: userId,
        userId,
        kind: "e2b",
        startedAt: start,
        endedAt: new Date(start.getTime() + 60 * 60_000),
      },
    });
    const status = await computerDailyLimitStatus(db.prisma, userId, { now });
    expect(status.enabled).toBe(true);
    if (!status.enabled) return;
    expect(status.exceeded).toBe(true);
    const expectedMinutes = minutesUntilComputerDailyReset(now, "Asia/Jerusalem");
    expect(status.minutesUntilReset).toBe(expectedMinutes);
    expect(status.message).toBe(computerDailyLimitMessage(expectedMinutes, "he"));
  });
});