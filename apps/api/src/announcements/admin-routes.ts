import { createHash, timingSafeEqual } from "node:crypto";
import { ClientError } from "@rakazo/core";
import { Hono } from "hono";
import * as z from "zod";
import type { Announcements } from "./announcements.js";

const Text = z
  .object({
    he: z.string().trim().min(1).max(2000).optional(),
    en: z.string().trim().min(1).max(2000).optional(),
  })
  .refine((text) => text.he || text.en, { message: "Write it in he, en or both" });
const Who = z.string().trim().min(1).max(320);
const When = z.coerce.date().refine((date) => date.getTime() > Date.now(), {
  message: "Must be in the future",
});

const SendInput = z.object({
  title: Text,
  body: Text,
  user: Who.optional(),
  endsAt: When.optional(),
});
const RestrictInput = z.object({ user: Who, reason: Text, expiresAt: When.optional() });
const LiftInput = z.object({ user: Who });
const RevokeInput = z.object({ id: z.string().min(1).max(64) });

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * The operator's tools: send, list and revoke announcements, restrict and release accounts.
 * They answer only a bearer token from `ANNOUNCEMENTS_ADMIN_TOKEN`; with none set the routes
 * do not exist. Docs: docs/announcements.md.
 */
export function announcementAdminRoutes(deps: {
  announcements: Announcements;
  token: string | undefined;
}) {
  const app = new Hono();
  const expected = deps.token ? digest(deps.token) : undefined;
  if (!expected) return app;

  app.use("/api/admin/announcements/*", async (c, next) => {
    const given = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1];
    if (!given || !timingSafeEqual(digest(given), expected))
      return c.json({ error: "unauthorized" }, 401);
    await next();
  });

  const parse = async <T>(schema: z.ZodType<T>, request: Request): Promise<T> => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ClientError("BAD_REQUEST", "The body must be JSON", "INVALID_INPUT");
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ClientError("BAD_REQUEST", z.prettifyError(parsed.error), "INVALID_INPUT");
    }
    return parsed.data;
  };
  const account = async (who: string) => {
    const userId = await deps.announcements.findUserId(who);
    if (!userId) throw new ClientError("NOT_FOUND", "No account matches that id or email");
    return userId;
  };

  app.post("/api/admin/announcements/send", async (c) => {
    const input = await parse(SendInput, c.req.raw);
    const created = await deps.announcements.send({
      title: input.title,
      body: input.body,
      userId: input.user ? await account(input.user) : undefined,
      endsAt: input.endsAt,
    });
    return c.json({ id: created.id }, 201);
  });

  app.get("/api/admin/announcements/active", async (c) => {
    const { announcements, restrictions } = await deps.announcements.listActive();
    return c.json({ announcements, restrictions });
  });

  app.post("/api/admin/announcements/revoke", async (c) => {
    await deps.announcements.revoke((await parse(RevokeInput, c.req.raw)).id);
    return c.json({ ok: true });
  });

  app.post("/api/admin/announcements/restrict", async (c) => {
    const input = await parse(RestrictInput, c.req.raw);
    const created = await deps.announcements.restrict({
      userId: await account(input.user),
      reason: input.reason,
      expiresAt: input.expiresAt,
    });
    return c.json({ id: created.id }, 201);
  });

  app.post("/api/admin/announcements/lift", async (c) => {
    const lifted = await deps.announcements.lift(
      await account((await parse(LiftInput, c.req.raw)).user),
    );
    return c.json({ lifted });
  });

  app.onError((error, c) => {
    if (error instanceof ClientError) {
      const status = {
        BAD_REQUEST: 400,
        UNAUTHORIZED: 401,
        FORBIDDEN: 403,
        NOT_FOUND: 404,
        CONFLICT: 409,
        TOO_MANY_REQUESTS: 429,
        SERVICE_UNAVAILABLE: 503,
      }[error.kind] as 400;
      return c.json({ error: error.code, message: error.message }, status);
    }
    throw error;
  });

  return app;
}
