import type {
  CustomerInfo,
  PurchasesIntroPrice,
  PurchasesOfferings,
  PurchasesPackage,
} from "react-native-purchases";

/** The one plan the app sells, as set up in the store billing dashboard. */
export const STORE_ENTITLEMENT_ID = "sparkai_pro";
const STORE_OFFERING_ID = "default";
const STORE_PACKAGE_ID = "$rc_monthly";

const DAYS_PER_UNIT: Record<string, number> = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 };

/** What the store shows for the subscription, so price and trial are never written in the app. */
export type StoreOffer = {
  pkg: PurchasesPackage;
  /** Localized by the store, in the buyer's currency. */
  price: string;
  /** Free trial length when this buyer can still start one. */
  trialDays: number | null;
};

/** The store's view of the subscription, shown in Settings. The server alone decides access. */
export type StoreSubscription = {
  active: boolean;
  trial: boolean;
  willRenew: boolean;
  expiresAt: string | null;
};

export function storePackage(offerings: PurchasesOfferings): PurchasesPackage | null {
  return (
    offerings.all[STORE_OFFERING_ID]?.availablePackages.find(
      (candidate) => candidate.identifier === STORE_PACKAGE_ID,
    ) ?? null
  );
}

/** A free introductory period's length in days; null when the intro offer is not free. */
export function freeTrialDays(intro: PurchasesIntroPrice | null | undefined): number | null {
  if (!intro || intro.price !== 0) return null;
  const perUnit = DAYS_PER_UNIT[intro.periodUnit.toUpperCase()];
  if (!perUnit) return null;
  return perUnit * intro.periodNumberOfUnits * Math.max(1, intro.cycles);
}

export function storeSubscription(info: CustomerInfo): StoreSubscription | null {
  const entitlement = info.entitlements.all[STORE_ENTITLEMENT_ID];
  if (!entitlement) return null;
  return {
    active: entitlement.isActive,
    trial: entitlement.periodType === "TRIAL",
    willRenew: entitlement.willRenew,
    expiresAt: entitlement.expirationDate,
  };
}

/** The buyer closed the store's purchase sheet, which is not a failure. */
export function purchaseCancelled(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { userCancelled?: unknown }).userCancelled === true
  );
}
