import { ClientError } from "../primitives/client-error.js";

/** What a client switches on to show the paywall. */
export const SUBSCRIPTION_REQUIRED_CODE = "subscription_required";

/** A run or send refused because the account has no active subscription. */
export const SUBSCRIPTION_REQUIRED_ERROR = "Subscribe to keep running your agents.";

export class SubscriptionRequiredError extends ClientError {
  constructor() {
    super("FORBIDDEN", SUBSCRIPTION_REQUIRED_ERROR, SUBSCRIPTION_REQUIRED_CODE);
    this.name = "SubscriptionRequiredError";
  }
}

/**
 * Whether the deployment blocks work without an active subscription, and the user ids it always
 * lets through. Off unless `SPARK_BILLING_ENFORCED` is set, so nothing is blocked by default.
 */
export function readSubscriptionGate(env: NodeJS.ProcessEnv = process.env): {
  enforced: boolean;
  exemptUserIds: ReadonlySet<string>;
} {
  const enforcedRaw: string = env.SPARK_BILLING_ENFORCED ?? "";
  const enforced = ["1", "true", "yes"].includes(enforcedRaw.trim().toLowerCase());
  const exemptIdsRaw: string = env.SPARK_BILLING_EXEMPT_USER_IDS ?? "";
  const exemptUserIds = new Set<string>(
    exemptIdsRaw
      .split(",")
      .map((id: string) => id.trim())
      .filter((id: string) => id.length > 0),
  );
  return { enforced, exemptUserIds };
}
