import type { StoreEntitlement } from "@rakazo/adapter-kit";
import { RevenueCatSubscriptionProvider } from "@rakazo/adapters";
import type { PrismaClient } from "@rakazo/db";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  mountStoreSubscriptionWebhook,
  STORE_SUBSCRIPTION_WEBHOOK_PATH,
} from "./store-subscription-webhook.js";

const db = vi.hoisted(() => ({
  applied: new Set<string>(),
  synced: [] as { userId: string; entitlement: StoreEntitlement | null }[],
}));

vi.mock("@rakazo/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@rakazo/db")>()),
  billingWebhookEventApplied: async (_prisma: unknown, eventId: string) => db.applied.has(eventId),
  recordBillingWebhookEvent: async (_prisma: unknown, eventId: string) => {
    db.applied.add(eventId);
  },
  syncStoreSubscriber: async (
    _prisma: unknown,
    userId: string,
    load: () => Promise<StoreEntitlement | null>,
  ) => {
    db.synced.push({ userId, entitlement: await load() });
    return true;
  },
}));

const SECRET = "fixture-webhook-secret";
const EVENT = JSON.stringify({
  api_version: "1.0",
  event: { id: "evt-1", type: "RENEWAL", app_user_id: "user-1", aliases: ["user-1"] },
});

function mount(fetchImpl: typeof fetch) {
  const app = new Hono();
  mountStoreSubscriptionWebhook(app, {
    prisma: {} as PrismaClient,
    provider: new RevenueCatSubscriptionProvider({
      secretApiKey: "fixture-api-key",
      webhookAuthorization: SECRET,
      fetch: fetchImpl,
      now: () => Date.parse("2027-01-10T00:00:00Z"),
    }),
  });
  return app;
}

const subscriber = () =>
  Response.json({
    subscriber: {
      entitlements: {
        sparkai_pro: { expires_date: "2027-02-10T00:00:00Z", product_identifier: "pro.monthly" },
      },
      subscriptions: { "pro.monthly": { period_type: "normal" } },
    },
  });

function post(authorization: string | null): RequestInit {
  const headers: Record<string, string> = authorization === null ? {} : { authorization };
  return { method: "POST", headers, body: EVENT };
}

describe("store subscription webhook", () => {
  beforeEach(() => {
    db.applied.clear();
    db.synced.length = 0;
  });

  it("refuses a delivery with a wrong or missing secret before reading anything", async () => {
    const fetchImpl = vi.fn(async () => subscriber());
    const app = mount(fetchImpl as unknown as typeof fetch);
    expect((await app.request(STORE_SUBSCRIPTION_WEBHOOK_PATH, post("wrong"))).status).toBe(401);
    expect((await app.request(STORE_SUBSCRIPTION_WEBHOOK_PATH, post(null))).status).toBe(401);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(db.synced).toEqual([]);
  });

  it("re-reads the subscriber and records the event", async () => {
    const app = mount(vi.fn(async () => subscriber()) as unknown as typeof fetch);
    const res = await app.request(STORE_SUBSCRIPTION_WEBHOOK_PATH, post(SECRET));
    expect(res.status).toBe(200);
    expect(db.synced).toEqual([
      {
        userId: "user-1",
        entitlement: expect.objectContaining({ active: true, periodType: "normal" }),
      },
    ]);
    expect(db.applied.has("evt-1")).toBe(true);
  });

  it("answers a duplicate event without syncing again", async () => {
    const fetchImpl = vi.fn(async () => subscriber());
    const app = mount(fetchImpl as unknown as typeof fetch);
    await app.request(STORE_SUBSCRIPTION_WEBHOOK_PATH, post(SECRET));
    const again = await app.request(STORE_SUBSCRIPTION_WEBHOOK_PATH, post(SECRET));
    expect(again.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(db.synced).toHaveLength(1);
  });

  it("asks for a retry and leaves the event unrecorded when the lookup fails", async () => {
    const app = mount(
      vi.fn(async () => new Response("unavailable", { status: 503 })) as unknown as typeof fetch,
    );
    const res = await app.request(STORE_SUBSCRIPTION_WEBHOOK_PATH, post(SECRET));
    expect(res.status).toBe(500);
    expect(db.applied.has("evt-1")).toBe(false);
  });
});
