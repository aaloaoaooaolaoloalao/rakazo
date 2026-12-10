import { bestEffort } from "@rakazo/logging/best-effort";
import { useRouter } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import {
  currentReadySessionGeneration,
  currentSessionGeneration,
  loadSessionToken,
  subscribeSessionGeneration,
} from "../../lib/api/session";
import { subscribeSubscriptionRequired } from "../../lib/api/subscription-required";
import { isPaywallShown } from "../../lib/billing/billing";
import { identifyStoreCustomer } from "../../lib/billing/store-purchases";
import { storeSubscriptionsEnabled } from "../../lib/spark/product";

/**
 * Opens the store paywall whenever the server refuses work for want of a subscription, and signs
 * the store in as each account that signs in here, so purchases always reach that account.
 */
export function SubscriptionGate({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeSessionGeneration, currentReadySessionGeneration);
  const active = enabled && storeSubscriptionsEnabled();

  useEffect(() => {
    if (!active) return;
    return subscribeSubscriptionRequired(() => {
      if (!isPaywallShown()) router.push("/paywall");
    });
  }, [active, router]);

  useEffect(() => {
    if (!active || session !== currentSessionGeneration()) return;
    void loadSessionToken().then((token) => {
      if (token && session === currentSessionGeneration())
        void bestEffort("sign the store in", identifyStoreCustomer());
    });
  }, [active, session]);

  return null;
}
