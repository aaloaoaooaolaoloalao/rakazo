import { describe, expect, it, vi } from "vitest";
import {
  RevenueCatSubscriptionProvider,
  revenueCatConfigFromEnv,
} from "./revenuecat-subscriptions.js";

const NOW = Date.parse("2027-01-10T00:00:00Z");
const WEBHOOK_SECRET = "fixture-webhook-secret";
const API_KEY = "fixture-api-key";

function provider(fetchImpl: typeof fetch = vi.fn()) {
  return new RevenueCatSubscriptionProvider({
    secretApiKey: API_KEY,
    webhookAuthorization: WEBHOOK_SECRET,
    fetch: fetchImpl,
    now: () => NOW,
  });
}

function headers(authorization?: string) {
  return new Headers(authorization === undefined ? {} : { authorization });
}

function body(event: Record<string, unknown>) {
  return JSON.stringify({ api_version: "1.0", event });
}

function subscriberResponse(subscriber: Record<string, unknown>, status = 200) {
  return vi.fn(async () => Response.json({ subscriber }, { status })) as unknown as typeof fetch;
}

describe("RevenueCat webhook", () => {
  const renewal = body({ id: "evt-1", type: "RENEWAL", app_user_id: "user-1", aliases: [] });

  it("rejects a delivery without the authorization header", () => {
    expect(provider().parseWebhook(renewal, headers())).toBeNull();
  });

  it("rejects a delivery with the wrong authorization value", () => {
    expect(provider().parseWebhook(renewal, headers("fixture-webhook-secreT"))).toBeNull();
    expect(provider().parseWebhook(renewal, headers(`Bearer ${WEBHOOK_SECRET}`))).toBeNull();
  });

  it("names the event and its subscribers for an authentic delivery", () => {
    const parsed = provider().parseWebhook(
      body({
        id: "evt-2",
        type: "INITIAL_PURCHASE",
        app_user_id: "user-1",
        original_app_user_id: "$RCAnonymousID:abc",
        aliases: ["user-1", "$RCAnonymousID:abc"],
      }),
      headers(WEBHOOK_SECRET),
    );
    expect(parsed).toEqual({ eventId: "evt-2", appUserIds: ["user-1"] });
  });

  it("syncs both sides of a transfer", () => {
    const parsed = provider().parseWebhook(
      body({
        id: "evt-3",
        type: "TRANSFER",
        app_user_id: "user-2",
        transferred_from: ["user-1"],
        transferred_to: ["user-2"],
      }),
      headers(WEBHOOK_SECRET),
    );
    expect(parsed).toEqual({ eventId: "evt-3", appUserIds: ["user-1", "user-2"] });
  });

  it("ignores a test event", () => {
    expect(
      provider().parseWebhook(body({ id: "evt-4", type: "TEST" }), headers(WEBHOOK_SECRET)),
    ).toBe("ignored");
  });
});

describe("RevenueCat entitlement", () => {
  it("reads a running trial", async () => {
    const fetchImpl = subscriberResponse({
      entitlements: {
        sparkai_pro: {
          expires_date: "2027-01-15T00:00:00Z",
          grace_period_expires_date: null,
          product_identifier: "pro.monthly",
        },
      },
      subscriptions: { "pro.monthly": { period_type: "trial", unsubscribe_detected_at: null } },
    });
    await expect(provider(fetchImpl).getEntitlement("user/1")).resolves.toEqual({
      active: true,
      expiresAt: new Date("2027-01-15T00:00:00Z"),
      periodType: "trial",
      productId: "pro.monthly",
      willNotRenew: false,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.revenuecat.com/v1/subscribers/user%2F1",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${API_KEY}` }),
      }),
    );
  });

  it("reads an expired subscription as inactive", async () => {
    const fetchImpl = subscriberResponse({
      entitlements: {
        sparkai_pro: { expires_date: "2027-01-01T00:00:00Z", product_identifier: "pro.monthly" },
      },
      subscriptions: {
        "pro.monthly": { period_type: "normal", unsubscribe_detected_at: "2026-12-20T00:00:00Z" },
      },
    });
    await expect(provider(fetchImpl).getEntitlement("user-1")).resolves.toMatchObject({
      active: false,
      periodType: "normal",
      willNotRenew: true,
    });
  });

  it("keeps access through a billing grace period", async () => {
    const fetchImpl = subscriberResponse({
      entitlements: {
        sparkai_pro: {
          expires_date: "2027-01-01T00:00:00Z",
          grace_period_expires_date: "2027-01-12T00:00:00Z",
          product_identifier: "pro.monthly",
        },
      },
    });
    await expect(provider(fetchImpl).getEntitlement("user-1")).resolves.toMatchObject({
      active: true,
      expiresAt: new Date("2027-01-12T00:00:00Z"),
    });
  });

  it("is null for a subscriber who never held the entitlement", async () => {
    const fetchImpl = subscriberResponse({ entitlements: {}, subscriptions: {} });
    await expect(provider(fetchImpl).getEntitlement("user-1")).resolves.toBeNull();
  });

  it("fails without echoing the response when the lookup is refused", async () => {
    const fetchImpl = subscriberResponse({ message: API_KEY }, 500);
    const failure = provider(fetchImpl).getEntitlement("user-1");
    await expect(failure).rejects.toThrow("RevenueCat subscriber lookup failed (500)");
    await expect(failure).rejects.not.toThrow(API_KEY);
  });
});

describe("revenueCatConfigFromEnv", () => {
  it("is off when neither key is set", () => {
    expect(revenueCatConfigFromEnv({})).toBeUndefined();
  });

  it("refuses a half-configured setup", () => {
    expect(() => revenueCatConfigFromEnv({ REVENUECAT_SECRET_API_KEY: "key" })).toThrow(
      "REVENUECAT_WEBHOOK_SECRET",
    );
  });
});
