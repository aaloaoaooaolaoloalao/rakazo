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

let agentToIntroduce: string | null = null;

/** The agent onboarding created before its owner subscribed; it greets once the purchase lands. */
export function rememberAgentToIntroduce(botId: string): void {
  agentToIntroduce = botId;
}

/**
 * Starts the first greeting of the remembered agent. The store tells the server about a purchase a
 * moment after the app knows, so a refused try keeps the agent for the next one. The server skips
 * an agent that has already run.
 */
export async function introducePendingAgent(): Promise<void> {
  const botId = agentToIntroduce;
  if (!botId) return;
  const done = await bestEffort(
    "introduce an agent after purchase",
    rpc("bots/introduce", { botId }),
  );
  if (done && agentToIntroduce === botId) agentToIntroduce = null;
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
