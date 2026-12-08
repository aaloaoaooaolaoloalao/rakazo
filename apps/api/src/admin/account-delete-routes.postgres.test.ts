import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asSystem, bootstrapUserSpace } from "@rakazo/db";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";

const databaseUrl = process.env.VERIFY_DATABASE === "1" ? process.env.DATABASE_URL : undefined;
const origin = "http://127.0.0.1:5173";
const TOKEN = "test-account-delete-admin-token-0123456789abcdef";
const PATH = "/api/admin/accounts/delete";

describe.skipIf(!databaseUrl)("account delete admin route (PostgreSQL)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const appOptions = async () => ({
    databaseUrl: databaseUrl!,
    dataDir: await mkdtemp(join(tmpdir(), "rakazo-admin-account-delete-")),
    sandboxProvider: "fake" as const,
    agentRuntime: "scripted" as const,
    wakeupDriver: "graphile" as const,
    webOrigin: origin,
    authUrl: origin,
  });

  const call = (
    app: Awaited<ReturnType<typeof createApp>>["app"],
    body: unknown,
    options: {
      token?: string;
      proto?: string;
      forwardedFor?: string;
    } = {},
  ) =>
    app.request(PATH, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(options.proto ? { "x-forwarded-proto": options.proto } : {}),
        ...(options.forwardedFor ? { "x-forwarded-for": options.forwardedFor } : {}),
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: JSON.stringify(body),
    });

  it("covers auth, transport, validation, org refusal, rate limits, and success", async () => {
    vi.stubEnv("ACCOUNT_DELETE_ADMIN_TOKEN", "");
    const disabled = await createApp(await appOptions());
    expect((await call(disabled.app, { userId: "x", email: "a@b.c", confirm: true })).status).toBe(
      404,
    );
    await disabled.stop();

    vi.stubEnv("ACCOUNT_DELETE_ADMIN_TOKEN", TOKEN);
    const handles = await createApp(await appOptions());
    const system = asSystem(handles.prisma);
    const id = randomUUID();
    const teammate = randomUUID();
    const email = `${id}@example.test`;

    try {
      await system.user.create({ data: { id, email, name: "Fixture" } });
      const { spaceId } = await bootstrapUserSpace(system, { id });

      expect((await call(handles.app, { userId: id, email, confirm: true })).status).toBe(401);
      expect(
        (await call(handles.app, { userId: id, email, confirm: true }, { token: "wrong" })).status,
      ).toBe(401);
      expect(
        (await call(handles.app, { userId: id, email, confirm: true }, { token: TOKEN })).status,
      ).toBe(401);
      expect(
        (
          await call(
            handles.app,
            { userId: id, email, confirm: true },
            { token: TOKEN, proto: "https" },
          )
        ).status,
      ).toBeGreaterThanOrEqual(400);

      expect(
        (
          await call(
            handles.app,
            { userId: id, email: `${teammate}@example.test`, confirm: true },
            { token: TOKEN, proto: "https" },
          )
        ).status,
      ).toBe(404);

      expect(
        (
          await call(
            handles.app,
            { userId: id, email, confirm: false as unknown as true },
            { token: TOKEN, proto: "https" },
          )
        ).status,
      ).toBe(400);

      const { organizationId } = await system.space.findUniqueOrThrow({
        where: { id: spaceId },
        select: { organizationId: true },
      });
      await system.user.create({
        data: { id: teammate, email: `${teammate}@example.test`, name: "Teammate" },
      });
      await system.member.create({
        data: {
          id: teammate,
          organizationId,
          userId: teammate,
          role: "member",
          createdAt: new Date(),
        },
      });
      expect(
        (
          await call(
            handles.app,
            { userId: id, email, confirm: true },
            { token: TOKEN, proto: "https", forwardedFor: "198.51.100.10" },
          )
        ).status,
      ).toBe(409);
      await system.member.delete({ where: { id: teammate } });

      const rateIp = "198.51.100.44";
      for (let i = 0; i < 5; i++) {
        expect(
          (
            await call(
              handles.app,
              { userId: randomUUID(), email: "nobody@example.test", confirm: true },
              { token: TOKEN, proto: "https", forwardedFor: rateIp },
            )
          ).status,
        ).toBeLessThan(500);
      }
      expect(
        (
          await call(
            handles.app,
            { userId: id, email, confirm: true },
            { token: TOKEN, proto: "https", forwardedFor: rateIp },
          )
        ).status,
      ).toBe(429);

      const ok = await call(
        handles.app,
        { userId: id, email, confirm: true },
        { token: TOKEN, proto: "https", forwardedFor: "198.51.100.55" },
      );
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({ ok: true, deletedUserId: id });
      expect(await system.user.count({ where: { id } })).toBe(0);
    } finally {
      await system.securityEvent.deleteMany({ where: { userId: id } });
      await system.organization.deleteMany({
        where: { members: { some: { userId: { in: [id, teammate] } } } },
      });
      await system.user.deleteMany({ where: { id: { in: [id, teammate] } } });
      await handles.stop();
    }
  }, 120_000);
});