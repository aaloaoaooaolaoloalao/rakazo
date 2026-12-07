import type { StoreSubscriptionProvider } from "@rakazo/adapter-kit";
import { RevenueCatSubscriptionProvider, revenueCatConfigFromEnv } from "@rakazo/adapters";
import type { PrismaClient } from "@rakazo/db";
import {
  billingWebhookEventApplied,
  recordBillingWebhookEvent,
  runAsSystem,
  syncStoreSubscriber,
} from "@rakazo/db";
import { getLogger } from "@rakazo/logging";
import type { Hono } from "hono";
import { readBoundedBody } from "../http/http-body.js";

export const STORE_SUBSCRIPTION_WEBHOOK_PATH = "/api/v1/billing/store/webhook";
const MAX_BODY_BYTES = 256 * 1024;

/**
 * Mounts the webhook when app store subscriptions are configured. Web billing keeps its customer
 * on the same per-organization billing account, so the two cannot run together.
 */
export function mountConfiguredStoreSubscriptions(
  app: Hono,
  deps: { prisma: PrismaClient; webBilling: boolean },
): void {
  const config = revenueCatConfigFromEnv();
  if (!config) return;
  if (deps.webBilling) {
    throw new Error("Configure web billing or app store subscriptions, not both");
  }
  mountStoreSubscriptionWebhook(app, {
    prisma: deps.prisma,
    provider: new RevenueCatSubscriptionProvider(config),
  });
}

/**
 * App store subscription changes. The delivery only names subscribers: each is re-read from the
 * provider, so events arriving out of order or repeated still leave the latest state. An event
 * is recorded as applied only after every subscriber it named was synced, so a failed delivery
 * is applied in full when the provider retries it.
 */
export function mountStoreSubscriptionWebhook(
  app: Hono,
  deps: { prisma: PrismaClient; provider: StoreSubscriptionProvider },
): void {
  app.post(STORE_SUBSCRIPTION_WEBHOOK_PATH, async (c) => {
    const raw = await readBoundedBody(c.req.raw, MAX_BODY_BYTES);
    if (raw === null) return c.json({ error: "Payload too large" }, 413);
    const event = deps.provider.parseWebhook(raw, c.req.raw.headers);
    if (event === null) return c.json({ error: "Unauthorized" }, 401);
    if (event === "ignored") return c.json({ ok: true });
    try {
      await runAsSystem("apply a store subscription event", async () => {
        if (await billingWebhookEventApplied(deps.prisma, event.eventId)) return;
        for (const userId of event.appUserIds) {
          await syncStoreSubscriber(deps.prisma, userId, () =>
            deps.provider.getEntitlement(userId),
          );
        }
        await recordBillingWebhookEvent(deps.prisma, event.eventId);
      });
    } catch (error) {
      // A non-2xx makes the provider deliver the event again.
      getLogger().error("store subscription webhook sync failed", {
        "billing.event_id": event.eventId,
        "error.message": error instanceof Error ? error.message : String(error),
      });
      return c.json({ error: "Sync failed" }, 500);
    }
    return c.json({ ok: true });
  });
}
