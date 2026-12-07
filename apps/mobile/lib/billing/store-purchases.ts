import { t } from "@lingui/core/macro";
import { bestEffort } from "@rakazo/logging/best-effort";
import type Purchases from "react-native-purchases";
import { currentSessionGeneration, registerSessionDiskCache } from "../api/session";
import { verifiedScope } from "../api/verified-scope";
import { storeSubscriptionKey } from "../spark/product";
import type { StoreOffer, StoreSubscription } from "./store-offer";
import { freeTrialDays, purchaseCancelled, storePackage, storeSubscription } from "./store-offer";

type Sdk = typeof Purchases;

let sdk: Promise<Sdk> | undefined;

/** Configured once, on first use; deferred so builds without the native module still start. */
function purchases(): Promise<Sdk> {
  const apiKey = storeSubscriptionKey();
  if (!apiKey) return Promise.reject(new Error(t`Subscriptions are not available.`));
  sdk ??= import("react-native-purchases").then((module) => {
    module.default.configure({ apiKey });
    return module.default;
  });
  void sdk.catch(() => {
    sdk = undefined;
  });
  return sdk;
}

/**
 * The SDK signed in as the server's user. A purchase made under any other id would be paid for
 * but never reach this account, so anything that buys or restores goes through here.
 */
async function signedInPurchases(): Promise<Sdk> {
  const store = await purchases();
  const generation = currentSessionGeneration();
  const { userId } = await verifiedScope();
  await store.logIn(userId);
  if (generation !== currentSessionGeneration() || (await store.getAppUserID()) !== userId) {
    throw new Error(t`Something went wrong. Try again.`);
  }
  return store;
}

/** Links this device's store purchases to the signed-in account, so status shows early. */
export async function identifyStoreCustomer(): Promise<void> {
  if (storeSubscriptionKey()) await signedInPurchases();
}

export async function loadStoreOffer(): Promise<StoreOffer | null> {
  const store = await signedInPurchases();
  const pkg = storePackage(await store.getOfferings());
  if (!pkg) return null;
  let trialDays = freeTrialDays(pkg.product.introPrice);
  if (trialDays) {
    const { INTRO_ELIGIBILITY_STATUS } = await import("react-native-purchases");
    const eligibility = await store.checkTrialOrIntroductoryPriceEligibility([
      pkg.product.identifier,
    ]);
    if (
      eligibility[pkg.product.identifier]?.status !==
      INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE
    )
      trialDays = null;
  }
  return { pkg, price: pkg.product.priceString, trialDays };
}

export async function loadStoreSubscription(): Promise<StoreSubscription | null> {
  const store = await signedInPurchases();
  return storeSubscription(await store.getCustomerInfo());
}

/** "cancelled" when the buyer closed the store's sheet. */
export async function buyStoreSubscription(
  offer: StoreOffer,
): Promise<StoreSubscription | null | "cancelled"> {
  const store = await signedInPurchases();
  try {
    const { customerInfo } = await store.purchasePackage(offer.pkg);
    return storeSubscription(customerInfo);
  } catch (error) {
    if (purchaseCancelled(error)) return "cancelled";
    throw error;
  }
}

export async function restoreStoreSubscription(): Promise<StoreSubscription | null> {
  const store = await signedInPurchases();
  return storeSubscription(await store.restorePurchases());
}

/** The store's customer center (change, cancel, refund, restore); resolves once it closes. */
export async function manageStoreSubscription(): Promise<void> {
  await signedInPurchases();
  const { default: storeUi } = await import("react-native-purchases-ui");
  await storeUi.presentCustomerCenter();
}

// Another account signing in on this device must not inherit the previous one's purchases.
registerSessionDiskCache((sameAccount) => {
  if (sameAccount || !sdk) return;
  const pending = sdk;
  return bestEffort(
    "sign the store SDK out",
    pending.then(async (store) => {
      if (!(await store.isAnonymous())) await store.logOut();
    }),
  );
});
