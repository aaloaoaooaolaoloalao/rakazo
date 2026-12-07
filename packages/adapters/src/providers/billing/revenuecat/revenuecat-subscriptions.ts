import { createHash, timingSafeEqual } from "node:crypto";
import type {
  StoreEntitlement,
  StoreSubscriptionEvent,
  StoreSubscriptionProvider,
} from "@rakazo/adapter-kit";
import { readBoundedJsonResponse } from "@rakazo/core";
import { z } from "zod";

/** The one paid entitlement the app sells. */
export const REVENUECAT_ENTITLEMENT_ID = "sparkai_pro";
const MAX_RESPONSE_BYTES = 1024 * 1024;
const ANONYMOUS_ID_PREFIX = "$RCAnonymousID:";

export interface RevenueCatConfig {
  secretApiKey: string;
  /** The exact Authorization header value set on the webhook in the RevenueCat dashboard. */
  webhookAuthorization: string;
  entitlementId?: string;
  apiBase?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

/** Undefined when neither key is set; a half-configured setup fails at startup. */
export function revenueCatConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): RevenueCatConfig | undefined {
  const values = {
    REVENUECAT_SECRET_API_KEY: env.REVENUECAT_SECRET_API_KEY?.trim(),
    REVENUECAT_WEBHOOK_SECRET: env.REVENUECAT_WEBHOOK_SECRET?.trim(),
  };
  if (!Object.values(values).some(Boolean)) return undefined;
  const missing = Object.entries(values)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length)
    throw new Error(`RevenueCat is partially configured; set ${missing.join(", ")}`);
  return {
    secretApiKey: values.REVENUECAT_SECRET_API_KEY ?? "",
    webhookAuthorization: values.REVENUECAT_WEBHOOK_SECRET ?? "",
  };
}

const webhookSchema = z.object({
  event: z.object({
    id: z.string().min(1),
    type: z.string(),
    app_user_id: z.string().nullish(),
    original_app_user_id: z.string().nullish(),
    aliases: z.array(z.string()).nullish(),
    transferred_from: z.array(z.string()).nullish(),
    transferred_to: z.array(z.string()).nullish(),
  }),
});

const subscriberSchema = z.object({
  subscriber: z.object({
    entitlements: z
      .record(
        z.string(),
        z.object({
          expires_date: z.string().nullish(),
          grace_period_expires_date: z.string().nullish(),
          product_identifier: z.string(),
        }),
      )
      .default({}),
    subscriptions: z
      .record(
        z.string(),
        z.object({
          period_type: z.string().nullish(),
          unsubscribe_detected_at: z.string().nullish(),
        }),
      )
      .default({}),
  }),
});

/** Compares digests, so neither a length difference nor the first differing byte shows. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

function laterDate(...values: (string | null | undefined)[]): Date | null {
  const times = values.flatMap((value) => {
    const time = value ? Date.parse(value) : Number.NaN;
    return Number.isFinite(time) ? [time] : [];
  });
  return times.length ? new Date(Math.max(...times)) : null;
}

export class RevenueCatSubscriptionProvider implements StoreSubscriptionProvider {
  private readonly entitlementId: string;
  private readonly apiBase: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  constructor(private readonly config: RevenueCatConfig) {
    if (!config.secretApiKey || !config.webhookAuthorization)
      throw new Error("RevenueCat needs a secret API key and a webhook authorization value");
    this.entitlementId = config.entitlementId ?? REVENUECAT_ENTITLEMENT_ID;
    this.apiBase = config.apiBase ?? "https://api.revenuecat.com";
    this.fetchImpl = config.fetch ?? fetch;
    this.now = config.now ?? Date.now;
  }

  describe() {
    return {
      id: "revenuecat",
      contractVersion: "1",
      adapterVersion: "0.1.0",
      capabilities: { trials: true },
    };
  }

  parseWebhook(rawBody: string, headers: Headers): StoreSubscriptionEvent | "ignored" | null {
    const given = headers.get("authorization");
    if (given === null || !sameSecret(given, this.config.webhookAuthorization)) return null;
    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return "ignored";
    }
    const parsed = webhookSchema.safeParse(json);
    if (!parsed.success) return "ignored";
    const { event } = parsed.data;
    if (event.type === "TEST") return "ignored";
    // A transfer moves purchases between customers, so both sides change.
    const ids =
      event.type === "TRANSFER"
        ? [...(event.transferred_from ?? []), ...(event.transferred_to ?? [])]
        : [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])];
    const appUserIds = [
      ...new Set(
        ids.filter((id): id is string => Boolean(id) && !id?.startsWith(ANONYMOUS_ID_PREFIX)),
      ),
    ];
    return { eventId: event.id, appUserIds };
  }

  async getEntitlement(appUserId: string): Promise<StoreEntitlement | null> {
    const response = await this.fetchImpl(
      `${this.apiBase}/v1/subscribers/${encodeURIComponent(appUserId)}`,
      {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: {
          Authorization: `Bearer ${this.config.secretApiKey}`,
          Accept: "application/json",
        },
      },
    );
    // The status alone: the body can carry the subscriber's details.
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`RevenueCat subscriber lookup failed (${response.status})`);
    }
    const parsed = subscriberSchema.safeParse(
      await readBoundedJsonResponse(response, MAX_RESPONSE_BYTES),
    );
    // The schema error would quote the subscriber's fields.
    if (!parsed.success) throw new Error("RevenueCat returned an unexpected subscriber shape");
    const { subscriber } = parsed.data;
    const entitlement = subscriber.entitlements[this.entitlementId];
    if (!entitlement) return null;
    const productId = entitlement.product_identifier;
    const subscription = subscriber.subscriptions[productId];
    const expiresAt = entitlement.expires_date
      ? laterDate(entitlement.expires_date, entitlement.grace_period_expires_date)
      : null;
    return {
      active: expiresAt === null || expiresAt.getTime() > this.now(),
      expiresAt,
      periodType: subscription?.period_type?.toLowerCase() === "trial" ? "trial" : "normal",
      productId,
      willNotRenew: Boolean(subscription?.unsubscribe_detected_at),
    };
  }
}
