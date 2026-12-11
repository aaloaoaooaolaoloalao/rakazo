import { bestEffort } from "@rakazo/logging/best-effort";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import {
  currentReadySessionGeneration,
  currentSessionGeneration,
  loadSessionToken,
  subscribeSessionGeneration,
} from "../../lib/api/session";
import { subscribeSubscriptionRequired } from "../../lib/api/subscription-required";
import { isPaywallShown } from "../../lib/billing/billing";
import { identifyStoreCustomer } from "../../lib/billing/store-purchases";
import {
  introducePendingAgent,
  refreshSubscriptionAccess,
} from "../../lib/billing/subscription-access";
import { storeSubscriptionsEnabled } from "../../lib/spark/product";

/** Routes where the paywall must not open by itself: onboarding asks for payment at its own step. */
function paywallHeldBack(pathname: string) {
  return pathname.startsWith("/onboarding") || pathname.startsWith("/sign-in");
}

/**
 * Opens the store paywall whenever the server refuses work for want of a subscription, and again
 * on app open and each return to the foreground while the account has none (closable, never
 * stacked). It also signs the store in as each account that signs in here, so purchases always
 * reach that account.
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

  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  // Reads once per session and on each return to the foreground; no timers.
  useEffect(() => {
    if (!active || !session || session !== currentSessionGeneration()) return;
    let cancelled = false;
    let checking = false;
    const check = async () => {
      if (checking || isPaywallShown() || paywallHeldBack(pathnameRef.current)) return;
      checking = true;
      try {
        const access = await refreshSubscriptionAccess();
        if (access === true) void introducePendingAgent();
        // The route may have changed while the server answered.
        if (cancelled || access !== false) return;
        if (isPaywallShown() || paywallHeldBack(pathnameRef.current)) return;
        router.push("/paywall?dismissible=1");
      } finally {
        checking = false;
      }
    };
    void check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [active, session, router]);

  useEffect(() => {
    if (!active || session !== currentSessionGeneration()) return;
    void loadSessionToken().then((token) => {
      if (token && session === currentSessionGeneration())
        void bestEffort("sign the store in", identifyStoreCustomer());
    });
  }, [active, session]);

  return null;
}
