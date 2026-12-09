import type { PrismaClient } from "@rakazo/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveStoreSubscriptionError } from "./admin-command.js";
import { operatorAccountDeletionPreflight } from "./account-delete.js";

const mocks = vi.hoisted(() => ({
  adminBillingProvider: vi.fn<() => unknown>(),
  ownedBillingAccounts: vi.fn(),
  personalOrganizationIds: vi.fn(),
  activeStoreSubscriptionRequiringConfirm: vi.fn(),
}));

vi.mock("./billing-provider.js", () => ({
  adminBillingProvider: mocks.adminBillingProvider,
}));

vi.mock("@rakazo/db", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ownedBillingAccounts: mocks.ownedBillingAccounts,
  personalOrganizationIds: mocks.personalOrganizationIds,
  activeStoreSubscriptionRequiringConfirm: mocks.activeStoreSubscriptionRequiringConfirm,
}));

const prisma = {} as PrismaClient;
const env = { wakeupDriver: "graphile" } as const;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.personalOrganizationIds.mockResolvedValue(["org_fixture"]);
  mocks.ownedBillingAccounts.mockResolvedValue([]);
  mocks.activeStoreSubscriptionRequiringConfirm.mockResolvedValue(null);
});

describe("operatorAccountDeletionPreflight", () => {
  it("still refuses Stripe billing records when no web billing provider is configured", async () => {
    mocks.adminBillingProvider.mockReturnValue(undefined);
    mocks.ownedBillingAccounts.mockResolvedValue([
      {
        organizationId: "org_fixture",
        customerId: "cus_fixture",
        status: "active",
        currentPeriodEndsAt: null,
        endedAt: null,
      },
    ]);
    await expect(operatorAccountDeletionPreflight(prisma, env, "user_fixture")).rejects.toThrow(
      "Configure billing before deleting an account with billing records",
    );
  });

  it("allows store billing records without a web billing provider", async () => {
    mocks.adminBillingProvider.mockReturnValue(undefined);
    mocks.ownedBillingAccounts.mockResolvedValue([
      {
        organizationId: "org_fixture",
        customerId: "user_fixture",
        status: "canceled",
        currentPeriodEndsAt: new Date("2026-01-01T00:00:00Z"),
        endedAt: new Date("2026-01-01T00:00:00Z"),
      },
    ]);
    await expect(
      operatorAccountDeletionPreflight(prisma, env, "user_fixture"),
    ).resolves.toBeUndefined();
  });

  it("requires confirmation for an active store subscription", async () => {
    mocks.adminBillingProvider.mockReturnValue(undefined);
    mocks.activeStoreSubscriptionRequiringConfirm.mockResolvedValue({
      status: "active",
      currentPeriodEndsAt: new Date("2027-02-01T00:00:00Z"),
    });
    await expect(operatorAccountDeletionPreflight(prisma, env, "user_fixture")).rejects.toBeInstanceOf(
      ActiveStoreSubscriptionError,
    );
    await expect(
      operatorAccountDeletionPreflight(prisma, env, "user_fixture", {
        confirmActiveSubscription: true,
      }),
    ).resolves.toBeUndefined();
  });
});