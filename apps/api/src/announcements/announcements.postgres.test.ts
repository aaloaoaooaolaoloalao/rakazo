import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asSystem } from "@rakazo/db";
import { expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { announcementAdminRoutes } from "./admin-routes.js";
import { createAnnouncements } from "./announcements.js";

const databaseUrl = process.env.VERIFY_DATABASE === "1" ? process.env.DATABASE_URL : undefined;
const origin = "http://127.0.0.1:5173";

it.skipIf(!databaseUrl)(
  "shows banners until dismissed and blocks a restricted account until it is lifted",
  async () => {
    const handles = await createApp({
      databaseUrl: databaseUrl!,
      dataDir: await mkdtemp(join(tmpdir(), "rakazo-announcements-")),
      sandboxProvider: "fake",
      agentRuntime: "scripted",
      wakeupDriver: "memory",
      signupsEnabled: "true",
      webOrigin: origin,
      authUrl: origin,
    });
    const system = asSystem(handles.prisma);
    const stamp = Date.now();
    const signUp = async (name: string) => {
      const response = await handles.app.request("/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({
          email: `${name}-${stamp}@example.test`,
          password: "test-password-123",
          name,
        }),
      });
      expect(response.status).toBeLessThan(400);
      const cookie = response.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; ");
      const user = await system.user.findUniqueOrThrow({
        where: { email: `${name}-${stamp}@example.test` },
      });
      return { cookie, userId: user.id, email: user.email };
    };
    const rpc = (cookie: string, path: string, json: unknown = {}) =>
      handles.app.request(`/rpc/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin, cookie },
        body: JSON.stringify({ json }),
      });
    const announcements = createAnnouncements({
      prisma: handles.prisma,
      events: {},
      adminEmails: [],
    });
    try {
      const ada = await signUp("ada");
      const bo = await signUp("bo");

      const everyone = await announcements.send({
        title: { en: `Hello ${stamp}` },
        body: { en: "All" },
      });
      await announcements.send({
        title: { he: `שלום ${stamp}` },
        body: { he: "רק אדה" },
        userId: ada.userId,
      });
      await announcements.send({
        title: { en: `Old ${stamp}` },
        body: { en: "Ended" },
        endsAt: new Date(Date.now() - 1000),
      });
      const titlesFor = async (userId: string) =>
        (await announcements.active(userId)).banners
          .map((banner) => banner.title.en ?? banner.title.he)
          .filter((title) => title?.endsWith(String(stamp)))
          .sort();

      expect(await titlesFor(ada.userId)).toEqual([`Hello ${stamp}`, `שלום ${stamp}`]);
      expect(await titlesFor(bo.userId)).toEqual([`Hello ${stamp}`]);

      await announcements.dismiss(ada.userId, everyone.id);
      expect(await titlesFor(ada.userId)).toEqual([`שלום ${stamp}`]);
      expect(await titlesFor(bo.userId)).toEqual([`Hello ${stamp}`]);

      expect((await rpc(ada.cookie, "me")).status).toBe(200);
      await announcements.restrict({ userId: ada.userId, reason: { en: "Spam" } });

      const blocked = await rpc(ada.cookie, "me");
      expect(blocked.status).toBe(403);
      expect(JSON.stringify(await blocked.json())).toContain("ACCOUNT_RESTRICTED");
      expect((await rpc(bo.cookie, "me")).status).toBe(200);

      const gate = await rpc(ada.cookie, "announcements/active");
      expect(gate.status).toBe(200);
      expect(JSON.stringify(await gate.json())).toContain("Spam");

      expect((await rpc(ada.cookie, "announcements/appeal", { text: "Sorry" })).status).toBe(200);
      expect((await rpc(ada.cookie, "announcements/appeal", { text: "Again" })).status).toBe(409);

      expect(await announcements.lift(ada.userId)).toBe(1);
      expect((await rpc(ada.cookie, "me")).status).toBe(200);

      await announcements.restrict({
        userId: bo.userId,
        reason: { en: "Short" },
        expiresAt: new Date(Date.now() - 1000),
      });
      expect(await announcements.activeRestriction(bo.userId)).toBeNull();
    } finally {
      await handles.stop();
    }
  },
);

it.skipIf(!databaseUrl)("answers the operator's routes only with the token", async () => {
  vi.stubEnv("ANNOUNCEMENTS_ADMIN_TOKEN", "test-admin-token");
  const handles = await createApp({
    databaseUrl: databaseUrl!,
    dataDir: await mkdtemp(join(tmpdir(), "rakazo-announcements-admin-")),
    sandboxProvider: "fake",
    agentRuntime: "scripted",
    wakeupDriver: "memory",
    webOrigin: origin,
    authUrl: origin,
  });
  try {
    const app = handles.app;
    const call = (path: string, body: unknown, token?: string) =>
      app.request(`/api/admin/announcements/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    expect((await call("send", { title: { en: "x" }, body: { en: "y" } })).status).toBe(401);
    expect((await call("send", { title: { en: "x" }, body: { en: "y" } }, "wrong")).status).toBe(
      401,
    );
    expect((await call("send", { title: {}, body: { en: "y" } }, "test-admin-token")).status).toBe(
      400,
    );
    expect(
      (
        await call(
          "restrict",
          { user: "nobody@example.test", reason: { en: "r" } },
          "test-admin-token",
        )
      ).status,
    ).toBe(404);
    const sent = await call("send", { title: { en: "x" }, body: { en: "y" } }, "test-admin-token");
    expect(sent.status).toBe(201);
    const announcements = createAnnouncements({
      prisma: handles.prisma,
      events: {},
      adminEmails: [],
    });
    expect(announcementAdminRoutes({ announcements, token: undefined }).routes).toHaveLength(0);
  } finally {
    vi.unstubAllEnvs();
    await handles.stop();
  }
});
