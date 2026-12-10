import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../database/client.js";
import {
  hasActiveSubscription,
  isStoreBillingCustomer,
  readStoreSubscription,
  storeEntitlementSnapshot,
  storeSubscriptionRequiresConfirm,
} from "./store-subscriptions.js";

const NOW = new Date("2027-01-10T00:00:00Z");
const ENFORCED = { SPARK_BILLING_ENFORCED: "true" };

function prismaWith(
  account: {
    status: string | null;
    currentPeriodEndsAt: Date | null;
    cancelAtPeriodEnd?: boolean;
  } | null,
): Pick<PrismaClient, "billingAccount"> & { findUnique: ReturnType<typeof vi.fn> } {
  const findUnique = vi.fn(async () => account);
  return { billingAccount: { findUnique }, findUnique } as never;
}

describe("hasActiveSubscription", () => {
  it("lets everyone through while enforcement is off", async () => {
    const prisma = prismaWith(null);
    await expect(hasActiveSubscription(prisma, "user-1", { now: NOW, env: {} })).resolves.toBe(
      true,
    );
    expect(prisma.findUnique).not.toHaveBeenCalled();
  });

  it("lets an exempt user through without a subscription", async () => {
    const prisma = prismaWith(null);
    const env = { ...ENFORCED, SPARK_BILLING_EXEMPT_USER_IDS: "user-0, user-1" };
    await expect(hasActiveSubscription(prisma, "user-1", { now: NOW, env })).resolves.toBe(true);
    expect(prisma.findUnique).not.toHaveBeenCalled();
  });

  it("blocks a user who never subscribed", async () => {
    await expect(
      hasActiveSubscription(prismaWith(null), "user-1", { now: NOW, env: ENFORCED }),
    ).resolves.toBe(false);
  });

  it("allows an active subscription before its expiry", async () => {
    const prisma = prismaWith({
      status: "active",
      currentPeriodEndsAt: new Date("2027-02-01T00:00:00Z"),
    });
    await expect(
      hasActiveSubscription(prisma, "user-1", { now: NOW, env: ENFORCED }),
    ).resolves.toBe(true);
    expect(prisma.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { customerId: "user-1" } }),
    );
  });

  it("blocks a subscription past its expiry even when no webhook ended it", async () => {
    const prisma = prismaWith({
      status: "trialing",
      currentPeriodEndsAt: new Date("2027-01-09T00:00:00Z"),
    });
    await expect(
      hasActiveSubscription(prisma, "user-1", { now: NOW, env: ENFORCED }),
    ).resolves.toBe(false);
  });

  it("blocks an expired subscription", async () => {
    const prisma = prismaWith({
      status: "canceled",
      currentPeriodEndsAt: new Date("2027-01-09T00:00:00Z"),
    });
    await expect(
      hasActiveSubscription(prisma, "user-1", { now: NOW, env: ENFORCED }),
    ).resolves.toBe(false);
  });
});

describe("isStoreBillingCustomer", () => {
  it("matches the subscriber id used when syncing store entitlements", () => {
    expect(isStoreBillingCustomer("user-1", "user-1")).toBe(true);
    expect(isStoreBillingCustomer("cus_fixture", "user-1")).toBe(false);
  });
});

describe("storeSubscriptionRequiresConfirm", () => {
  const now = NOW;

  it("requires confirmation for live subscription states", () => {
    for (const status of ["active", "trialing", "past_due"] as const) {
      expect(
        storeSubscriptionRequiresConfirm(
          { status, currentPeriodEndsAt: new Date("2027-01-01T00:00:00Z"), endedAt: null },
          now,
        ),
      ).toBe(true);
    }
  });

  it("skips canceled subscriptions that already ended", () => {
    expect(
      storeSubscriptionRequiresConfirm(
        {
          status: "canceled",
          currentPeriodEndsAt: new Date("2027-01-01T00:00:00Z"),
          endedAt: new Date("2027-01-01T00:00:00Z"),
        },
        now,
      ),
    ).toBe(false);
  });

  it("requires confirmation before expiry when the record has not ended", () => {
    expect(
      storeSubscriptionRequiresConfirm(
        {
          status: "canceled",
          currentPeriodEndsAt: new Date("2027-02-01T00:00:00Z"),
          endedAt: null,
        },
        now,
      ),
    ).toBe(true);
  });
});

describe("readStoreSubscription", () => {
  const LATER = new Date("2027-02-01T00:00:00Z");

  it("reads a renewing trial with its end date", async () => {
    const prisma = prismaWith({
      status: "trialing",
      currentPeriodEndsAt: LATER,
      cancelAtPeriodEnd: false,
    });
    await expect(readStoreSubscription(prisma, "user-1", NOW)).resolves.toEqual({
      active: true,
      trial: true,
      willRenew: true,
      expiresAt: "2027-02-01T00:00:00.000Z",
    });
    expect(prisma.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { customerId: "user-1" } }),
    );
  });

  it("says an active subscription set to end does not renew", async () => {
    const prisma = prismaWith({
      status: "active",
      currentPeriodEndsAt: LATER,
      cancelAtPeriodEnd: true,
    });
    await expect(readStoreSubscription(prisma, "user-1", NOW)).resolves.toMatchObject({
      active: true,
      trial: false,
      willRenew: false,
    });
  });

  it("reads a subscription past its expiry as inactive, as the gate does", async () => {
    const prisma = prismaWith({
      status: "trialing",
      currentPeriodEndsAt: new Date("2027-01-09T00:00:00Z"),
      cancelAtPeriodEnd: false,
    });
    await expect(readStoreSubscription(prisma, "user-1", NOW)).resolves.toMatchObject({
      active: false,
      trial: false,
      willRenew: false,
    });
  });

  it("is null when the server never stored a subscription", async () => {
    await expect(readStoreSubscription(prismaWith(null), "user-1", NOW)).resolves.toBeNull();
  });
});

describe("storeEntitlementSnapshot", () => {
  it("stores a trial as trialing until it ends", () => {
    const expiresAt = new Date("2027-01-15T00:00:00Z");
    expect(
      storeEntitlementSnapshot({
        active: true,
        expiresAt,
        periodType: "trial",
        productId: "pro.monthly",
        willNotRenew: false,
      }),
    ).toMatchObject({
      status: "trialing",
      trialEndsAt: expiresAt,
      currentPeriodEndsAt: expiresAt,
      endedAt: null,
    });
  });

  it("stores a lapsed entitlement as canceled", () => {
    const expiresAt = new Date("2027-01-01T00:00:00Z");
    expect(
      storeEntitlementSnapshot({
        active: false,
        expiresAt,
        periodType: "normal",
        productId: "pro.monthly",
        willNotRenew: true,
      }),
    ).toMatchObject({ status: "canceled", trialEndsAt: null, endedAt: expiresAt });
  });
});
