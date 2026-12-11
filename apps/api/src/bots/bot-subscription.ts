import type { Actor } from "@rakazo/contracts";
import { SubscriptionRequiredError } from "@rakazo/core";
import { hasActiveSubscription, runAsSystem } from "@rakazo/db";
import type { RouterDeps } from "../router.js";

/** Refuses with the paywall error unless the user may start work. */
export async function requireSubscription(deps: RouterDeps, actor: Actor): Promise<void> {
  if (!(await hasActiveSubscription(deps.prisma, actor.userId))) {
    throw new SubscriptionRequiredError();
  }
}

/**
 * A person may create their first agent before paying, so onboarding can show it; every other
 * agent needs a subscription. Imports and templates start inert and stay open.
 */
export async function requireSubscriptionForNewAgent(
  deps: RouterDeps,
  actor: Actor,
): Promise<void> {
  if (await hasActiveSubscription(deps.prisma, actor.userId)) return;
  const owned = await runAsSystem("count the agents an unsubscribed user has", () =>
    deps.prisma.bot.count({ where: { userId: actor.userId } }),
  );
  if (owned > 0) throw new SubscriptionRequiredError();
}
