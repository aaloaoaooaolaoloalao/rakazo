import type { CustomerInfo, PurchasesIntroPrice, PurchasesOfferings } from "react-native-purchases";
import { describe, expect, it } from "vitest";
import { freeTrialDays, purchaseCancelled, storePackage, storeSubscription } from "./store-offer";

function intro(fields: Partial<PurchasesIntroPrice>): PurchasesIntroPrice {
  return {
    price: 0,
    priceString: "$0.00",
    cycles: 1,
    period: "P1W",
    periodUnit: "WEEK",
    periodNumberOfUnits: 1,
    ...fields,
  };
}

describe("store offer", () => {
  it("reads a free trial's length in days from the store's intro offer", () => {
    expect(freeTrialDays(intro({}))).toBe(7);
    expect(freeTrialDays(intro({ periodUnit: "DAY", periodNumberOfUnits: 3 }))).toBe(3);
  });

  it("offers no free trial when the intro offer is paid or missing", () => {
    expect(freeTrialDays(intro({ price: 0.99 }))).toBeNull();
    expect(freeTrialDays(null)).toBeNull();
  });

  it("picks the monthly package of the default offering only", () => {
    const monthly = { identifier: "$rc_monthly" };
    const offerings = {
      all: {
        default: { availablePackages: [{ identifier: "$rc_annual" }, monthly] },
        other: { availablePackages: [{ identifier: "$rc_monthly" }] },
      },
    } as unknown as PurchasesOfferings;
    expect(storePackage(offerings)).toBe(monthly);
    expect(storePackage({ all: {} } as unknown as PurchasesOfferings)).toBeNull();
  });

  it("reads the subscription from the app's entitlement", () => {
    const info = {
      entitlements: {
        all: {
          sparkai_pro: {
            isActive: true,
            periodType: "TRIAL",
            willRenew: true,
            expirationDate: "2026-12-14T00:00:00Z",
          },
        },
      },
    } as unknown as CustomerInfo;
    expect(storeSubscription(info)).toEqual({
      active: true,
      trial: true,
      willRenew: true,
      expiresAt: "2026-12-14T00:00:00Z",
    });
    expect(storeSubscription({ entitlements: { all: {} } } as unknown as CustomerInfo)).toBeNull();
  });

  it("treats a closed purchase sheet as a cancel, not a failure", () => {
    expect(purchaseCancelled({ userCancelled: true })).toBe(true);
    expect(purchaseCancelled(new Error("network"))).toBe(false);
  });
});
