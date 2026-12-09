import type { JobPublisher, SecretStore, TransactionalEmailProvider } from "@rakazo/adapter-kit";
import type { Pool, PrismaClient } from "@rakazo/db";
import {
  activeStoreSubscriptionRequiringConfirm,
  assertNoOwnedOrganizationWithMembers,
  OwnedOrganizationHasMembersError,
} from "@rakazo/db";
import { hasValidBearerToken } from "@rakazo/core/node/secrets-guard";
import { getLogger } from "@rakazo/logging";
import type { Context } from "hono";
import { Hono } from "hono";
import * as z from "zod";
import type { AppEnv } from "../env.js";
import { cancelBody, readBoundedBody } from "../http/http-body.js";
import { throttleKey, windowCounter } from "../http/window-counter.js";
import { deleteOperatorAccount } from "../cli/admin/account-delete.js";
import type { AdminContext } from "../cli/admin/admin-command.js";
import { AdminCommandError } from "../cli/admin/admin-command.js";
import { sendAccountDeletionNotifyEmail } from "./account-deletion-notify-email.js";
import { readAccountDeleteAdminToken, readAdminAllowedIps } from "./account-delete-token.js";

const PATH = "/api/admin/accounts/delete";
const BODY_LIMIT_BYTES = 2 * 1024;
const ATTEMPTS_PER_WINDOW = 5;
const WINDOW_MS = 10 * 60 * 1000;
const BAD_TOKEN_LIMIT = 5;
const LOCKOUT_MS = 30 * 60 * 1000;

const DeleteInput = z.object({
  userId: z.string().trim().min(1).max(64),
  email: z.email().trim().max(320),
  confirm: z.literal(true),
  reason: z.string().max(1000).optional(),
  notifyEmail: z.boolean().optional(),
  confirmActiveSubscription: z.boolean().optional(),
});

type AuditResult =
  | "deleted"
  | "unauthorized"
  | "insecure_transport"
  | "ip_denied"
  | "rate_limited"
  | "locked_out"
  | "invalid_input"
  | "target_mismatch"
  | "not_found"
  | "org_has_members"
  | "refused"
  | "active_subscription_blocked"
  | "deleted_notify_failed";

function requestIsHttps(c: Context): boolean {
  const forwarded = c.req.header("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded === "https") return true;
  try {
    return new URL(c.req.url).protocol === "https:";
  } catch {
    return false;
  }
}

type GenericError = { error: "unauthorized" } | { error: "not_found" };

function respondGeneric(c: Context, body: GenericError, status: 401 | 404) {
  return c.json(body, status, { "cache-control": "no-store" });
}

function audit(
  ip: string,
  userId: string | undefined,
  result: AuditResult,
  details?: { reason?: string },
) {
  getLogger().info("admin.account_delete.attempt", {
    ip,
    ...(userId ? { "user.id": userId } : {}),
    result,
    ...(details?.reason ? { reason: details.reason } : {}),
  });
}

function serializeStoreSubscription(subscription: {
  status: string | null;
  currentPeriodEndsAt: Date | null;
}) {
  return {
    status: subscription.status,
    currentPeriodEndsAt: subscription.currentPeriodEndsAt?.toISOString() ?? null,
  };
}

/**
 * Operator-only permanent account deletion over HTTPS with a dedicated bearer token.
 * Unset or weak `ACCOUNT_DELETE_ADMIN_TOKEN` leaves the route unmounted (404).
 */
export function accountDeleteAdminRoutes(deps: {
  prisma: PrismaClient;
  secrets: SecretStore;
  env: AppEnv;
  pool: Pool;
  clientIp: (c: Context) => string | undefined;
  useJobs?: AdminContext["useJobs"];
  email?: TransactionalEmailProvider;
  onEmailError?: (error: unknown) => void;
  token?: string;
  allowedIps?: Set<string>;
  now?: () => number;
}) {
  const app = new Hono();
  const token = deps.token ?? readAccountDeleteAdminToken();
  if (!token) return app;

  const allowedIps = deps.allowedIps ?? readAdminAllowedIps();
  const now = deps.now ?? Date.now;
  const attempts = windowCounter(WINDOW_MS, now);
  const badTokens = windowCounter(WINDOW_MS, now);
  const lockouts = new Map<string, number>();

  app.post(PATH, async (c) => {
    c.header("cache-control", "no-store");
    const ip = deps.clientIp(c) ?? "unknown";
    const key = throttleKey(ip);

    if (attempts(key) > ATTEMPTS_PER_WINDOW) {
      audit(ip, undefined, "rate_limited");
      return c.json({ error: "rate_limited" }, 429, { "cache-control": "no-store" });
    }

    const lockedUntil = lockouts.get(key);
    if (lockedUntil !== undefined && lockedUntil > now()) {
      audit(ip, undefined, "locked_out");
      return respondGeneric(c, { error: "unauthorized" }, 401);
    }

    if (!requestIsHttps(c)) {
      cancelBody(c.req.raw.body);
      audit(ip, undefined, "insecure_transport");
      return respondGeneric(c, { error: "unauthorized" }, 401);
    }

    if (allowedIps && !allowedIps.has(ip)) {
      cancelBody(c.req.raw.body);
      audit(ip, undefined, "ip_denied");
      return respondGeneric(c, { error: "unauthorized" }, 401);
    }

    if (!hasValidBearerToken(c.req.header("authorization"), token)) {
      cancelBody(c.req.raw.body);
      if (badTokens(key) > BAD_TOKEN_LIMIT) lockouts.set(key, now() + LOCKOUT_MS);
      audit(ip, undefined, "unauthorized");
      return respondGeneric(c, { error: "unauthorized" }, 401);
    }

    const text = await readBoundedBody(c.req.raw, BODY_LIMIT_BYTES);
    if (text === null) {
      audit(ip, undefined, "invalid_input");
      return c.json({ error: "bad_request" }, 400, { "cache-control": "no-store" });
    }

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      audit(ip, undefined, "invalid_input");
      return c.json({ error: "bad_request" }, 400, { "cache-control": "no-store" });
    }

    const parsed = DeleteInput.safeParse(body);
    if (!parsed.success) {
      audit(ip, undefined, "invalid_input");
      return c.json({ error: "bad_request" }, 400, { "cache-control": "no-store" });
    }

    const { userId, email, reason, notifyEmail, confirmActiveSubscription } = parsed.data;
    const user = await deps.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!user || user.email.toLowerCase() !== email.toLowerCase()) {
      audit(ip, userId, user ? "target_mismatch" : "not_found");
      return respondGeneric(c, { error: "not_found" }, 404);
    }

    try {
      await assertNoOwnedOrganizationWithMembers(deps.prisma, userId);
    } catch (error) {
      if (error instanceof OwnedOrganizationHasMembersError) {
        audit(ip, userId, "org_has_members");
        return c.json({ error: "conflict" }, 409, { "cache-control": "no-store" });
      }
      throw error;
    }

    const notifyAddress = user.email;

    if (!confirmActiveSubscription) {
      const active = await activeStoreSubscriptionRequiringConfirm(deps.prisma, userId);
      if (active) {
        audit(ip, userId, "active_subscription_blocked");
        return c.json(
          {
            error: "active_subscription",
            subscription: serializeStoreSubscription(active),
          },
          409,
          { "cache-control": "no-store" },
        );
      }
    }

    try {
      await deleteOperatorAccount(
        {
          env: deps.env,
          pool: deps.pool,
          prisma: deps.prisma,
          secrets: deps.secrets,
          useJobs: deps.useJobs,
          apiUrl: deps.env.apiUrl,
          inboundOrigin: deps.env.publishedInboundOrigin,
          signal: new AbortController().signal,
        },
        userId,
        { confirmActiveSubscription },
      );
    } catch (error) {
      if (error instanceof AdminCommandError) {
        audit(ip, userId, "refused", {
          reason: error instanceof Error ? error.message : String(error),
        });
        return c.json({ error: "refused" }, 503, { "cache-control": "no-store" });
      }
      throw error;
    }

    let emailSent: boolean | undefined;
    if (notifyEmail) {
      emailSent = await sendAccountDeletionNotifyEmail({
        email: deps.email,
        onEmailError: deps.onEmailError,
        to: notifyAddress,
        reason,
      });
      audit(ip, userId, emailSent ? "deleted" : "deleted_notify_failed");
    } else {
      audit(ip, userId, "deleted");
    }

    return c.json(
      { ok: true, deletedUserId: userId, ...(notifyEmail ? { emailSent } : {}) },
      200,
      { "cache-control": "no-store" },
    );
  });

  return app;
}