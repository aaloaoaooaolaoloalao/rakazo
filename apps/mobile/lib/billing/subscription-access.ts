import { bestEffort } from "@rakazo/logging/best-effort";
import type { useRouter } from "expo-router";
import { rpc } from "../api/api";
import { storeSubscriptionsEnabled } from "../spark/product";
import { isPaywallShown } from "./billing";

/**
 * Whether the signed-in user may start work now, as the server decides it (enforcement flag,
 * exemptions and the store subscription together). Null when it cannot be read, such as a server
 * that predates the procedure or a network failure, so callers never block on a guess.
 */
export async function refreshSubscriptionAccess(): Promise<boolean | null> {
  const result = await bestEffort("read subscription access", rpc("billing/subscriptionAccess"));
  return result ? result.access : null;
}

/**
 * Starts the first greeting of an agent that was created before its owner subscribed. Call it
 * once the purchase has landed; the server skips an agent that has already run.
 */
export async function introduceAgentAfterPurchase(botId: string): Promise<void> {
  await bestEffort("introduce an agent after purchase", rpc("bots/introduce", { botId }));
}

let checkingNewAgent = false;

/**
 * Runs `open` (the create-agent screen) when the account may start work, and opens the paywall
 * instead when the server says it may not. An unreadable answer opens the screen: the server
 * still refuses the create. Taps while the answer is pending do nothing.
 */
export function openNewAgentOrPaywall(
  router: ReturnType<typeof useRouter>,
  open: () => void,
): void {
  if (!storeSubscriptionsEnabled()) {
    open();
    return;
  }
  if (checkingNewAgent) return;
  checkingNewAgent = true;
  void refreshSubscriptionAccess().then((access) => {
    checkingNewAgent = false;
    if (access !== false) open();
    else if (!isPaywallShown()) router.push("/paywall?dismissible=1");
  });
}
