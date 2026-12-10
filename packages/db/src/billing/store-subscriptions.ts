import type { BillingSubscriptionSnapshot, StoreEntitlement } from "@rakazo/adapter-kit";
import { readSubscriptionGate } from "@rakazo/core";
import type { BillingAccount, PrismaClient } from "../database/client.js";
import { runAsSystem } from "../database/row-security.js";
import { IsolationError } from "../database/scope.js";
import {
  createBillingAccount,
  hasBillingAccess,
  ownedBillingAccounts,
  ownedOrganizationId,
  syncBillingSnapshot,
} from "./billing.js";
import { personalOrganizationIds } from "../spaces/spaces.js";

type StoreBillingAccount = Pick<
  BillingAccount,
  "organizationId" | "customerId" | "status" | "currentPeriodEndsAt" | "endedAt"
>;

/** App store billing uses the subscriber's user id as the stored billing customer id. */
export function isStoreBillingCustomer(customerId: string, userId: string): boolean {
  return customerId === userId;
}

/** Whether an operator must confirm before deleting an account that still has store billing. */
export function storeSubscriptionRequiresConfirm(
  account: Pick<BillingAccount, "status" | "currentPeriodEndsAt" | "endedAt">,
  now = new Date(),
): boolean {
  const status = account.status;
  if (status === "active" || status === "trialing" || status === "past_due") return true;
  if (account.endedAt) return false;
  return account.currentPeriodEndsAt !== null && account.currentPeriodEndsAt > now;
}

export function departingStoreBillingAccounts(
  billing: readonly StoreBillingAccount[],
  departingOrganizationIds: ReadonlySet<string>,
  userId: string,
): StoreBillingAccount[] {
  return billing.filter(
    (account) =>
      departingOrganizationIds.has(account.organizationId) &&
      isStoreBillingCustomer(account.customerId, userId),
  );
}

export function departingStripeBillingAccounts(
  billing: readonly StoreBillingAccount[],
  departingOrganizationIds: ReadonlySet<string>,
  userId: string,
): StoreBillingAccount[] {
  return billing.filter(
    (account) =>
      departingOrganizationIds.has(account.organizationId) &&
      !isStoreBillingCustomer(account.customerId, userId),
  );
}

export async function activeStoreSubscriptionRequiringConfirm(
  prisma: PrismaClient,
  userId: string,
  options: { now?: Date } = {},
): Promise<Pick<BillingAccount, "status" | "currentPeriodEndsAt"> | null> {
  const departing = new Set(await personalOrganizationIds(prisma, userId));
  const billing = await ownedBillingAccounts(prisma, userId);
  for (const account of departingStoreBillingAccounts(billing, departing, userId)) {
    if (storeSubscriptionRequiresConfirm(account, options.now)) {
      return { status: account.status, currentPeriodEndsAt: account.currentPeriodEndsAt };
    }
  }
  return null;
}

/**
 * Whether the user may start new work. Everyone may while enforcement is off, and exempt users
 * always may. Otherwise their app store subscription must grant access and must not have passed
 * its expiry, so a missed webhook never keeps an ended subscription running.
 */
export async function hasActiveSubscription(
  prisma: Pick<PrismaClient, "billingAccount">,
  userId: string,
  options: { now?: Date; env?: NodeJS.ProcessEnv } = {},
): Promise<boolean> {
  const gate = readSubscriptionGate(options.env);
  if (!gate.enforced || gate.exemptUserIds.has(userId)) return true;
  const account = await runAsSystem("check a subscription", () =>
    prisma.billingAccount.findUnique({
      where: { customerId: userId },
      select: { status: true, currentPeriodEndsAt: true },
    }),
  );
  return storeSubscriptionActive(account, options.now ?? new Date());
}

/** Granted and not past its expiry: the one rule the gate and the settings screen both use. */
function storeSubscriptionActive(
  account: { status: string | null; currentPeriodEndsAt: Date | null } | null,
  now: Date,
): boolean {
  if (!account || !hasBillingAccess(account.status)) return false;
  return account.currentPeriodEndsAt === null || account.currentPeriodEndsAt > now;
}

/** The user's app store subscription as the server stored it from the provider's webhook. */
export type StoreSubscriptionState = {
  active: boolean;
  trial: boolean;
  /** Whether it renews at `expiresAt`; false once it is set to end or has ended. */
  willRenew: boolean;
  /** When the current period (or trial) ends, ISO 8601. */
  expiresAt: string | null;
};

/**
 * The signed-in user's own store subscription, read from their billing account (whose customer
 * id is the user id). Active by the rule `hasActiveSubscription` applies when enforcement is on,
 * ignoring exemptions. Null when the server has never stored one for them.
 */
export async function readStoreSubscription(
  prisma: Pick<PrismaClient, "billingAccount">,
  userId: string,
  now: Date = new Date(),
): Promise<StoreSubscriptionState | null> {
  const account = await runAsSystem("read a store subscription", () =>
    prisma.billingAccount.findUnique({
      where: { customerId: userId },
      select: { status: true, currentPeriodEndsAt: true, cancelAtPeriodEnd: true },
    }),
  );
  if (!account) return null;
  const active = storeSubscriptionActive(account, now);
  return {
    active,
    trial: active && account.status === "trialing",
    willRenew: active && !account.cancelAtPeriodEnd,
    expiresAt: account.currentPeriodEndsAt?.toISOString() ?? null,
  };
}

/** The stored subscription for a store entitlement, in the shape every billing reader knows. */
export function storeEntitlementSnapshot(
  entitlement: StoreEntitlement | null,
): BillingSubscriptionSnapshot | null {
  if (!entitlement) return null;
  const trial = entitlement.periodType === "trial";
  return {
    subscriptionId: entitlement.productId,
    subscriptionItemId: entitlement.productId,
    priceId: entitlement.productId,
    status: entitlement.active ? (trial ? "trialing" : "active") : "canceled",
    seats: 1,
    trialEndsAt: trial ? entitlement.expiresAt : null,
    currentPeriodStartsAt: null,
    currentPeriodEndsAt: entitlement.expiresAt,
    cancelAtPeriodEnd: entitlement.willNotRenew,
    endedAt: entitlement.active ? null : entitlement.expiresAt,
  };
}

/**
 * Stores the user's current store entitlement on their own organization's billing account, whose
 * customer id is the user id. `load` reads it from the provider inside the sync, so a slower,
 * older sync never overwrites a newer one. False when no such user or organization exists.
 */
export async function syncStoreSubscriber(
  prisma: PrismaClient,
  userId: string,
  load: () => Promise<StoreEntitlement | null>,
): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return false;
  let organizationId: string;
  try {
    organizationId = await ownedOrganizationId(prisma, userId);
  } catch (error) {
    if (error instanceof IsolationError) return false;
    throw error;
  }
  const account = await createBillingAccount(prisma, { organizationId, customerId: userId });
  if (account.customerId !== userId) {
    throw new Error("The organization already bills through another billing customer");
  }
  await syncBillingSnapshot(prisma, userId, async () => storeEntitlementSnapshot(await load()));
  return true;
}

export async function billingWebhookEventApplied(
  prisma: Pick<PrismaClient, "billingWebhookEvent">,
  eventId: string,
): Promise<boolean> {
  return (await prisma.billingWebhookEvent.count({ where: { eventId } })) > 0;
}

export async function recordBillingWebhookEvent(
  prisma: Pick<PrismaClient, "billingWebhookEvent">,
  eventId: string,
): Promise<void> {
  await prisma.billingWebhookEvent.createMany({ data: [{ eventId }], skipDuplicates: true });
}
