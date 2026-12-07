import type { BillingSubscriptionSnapshot, StoreEntitlement } from "@rakazo/adapter-kit";
import { readSubscriptionGate } from "@rakazo/core";
import type { PrismaClient } from "../database/client.js";
import { runAsSystem } from "../database/row-security.js";
import { IsolationError } from "../database/scope.js";
import {
  createBillingAccount,
  hasBillingAccess,
  ownedOrganizationId,
  syncBillingSnapshot,
} from "./billing.js";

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
  if (!account || !hasBillingAccess(account.status)) return false;
  return (
    account.currentPeriodEndsAt === null ||
    account.currentPeriodEndsAt > (options.now ?? new Date())
  );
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
