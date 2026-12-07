import type { AdapterDescriptor } from "./types.js";

/** One subscriber's paid entitlement as the app store billing service reports it right now. */
export interface StoreEntitlement {
  /** Whether the entitlement grants access now, a billing grace period included. */
  active: boolean;
  /** When access ends, grace period included; null for an entitlement that never expires. */
  expiresAt: Date | null;
  /** "trial" while the store's free trial runs; any paid period is "normal". */
  periodType: "trial" | "normal";
  productId: string;
  /** The subscriber turned off renewal, so access ends at `expiresAt`. */
  willNotRenew: boolean;
}

/**
 * An authentic webhook delivery: its event id, for running each event once, and the subscribers
 * whose state may have changed. The payload is never trusted for state: product code re-reads
 * each subscriber with `getEntitlement`.
 */
export interface StoreSubscriptionEvent {
  eventId: string;
  appUserIds: string[];
}

/**
 * App store subscriptions (purchased in the mobile app, billed by the store). The app user id is
 * the product's own user id. Product code owns access rules; adapters own the vendor API.
 */
export interface StoreSubscriptionProvider {
  describe(): AdapterDescriptor<{ trials: boolean }>;
  /**
   * Checks the delivery's credentials before reading anything. `null` means it is not authentic;
   * "ignored" is an authentic delivery that changes no subscriber, such as a test event.
   */
  parseWebhook(rawBody: string, headers: Headers): StoreSubscriptionEvent | "ignored" | null;
  /** The subscriber's current entitlement, or null when they never held it. */
  getEntitlement(appUserId: string): Promise<StoreEntitlement | null>;
}
