import type { PrismaClient } from "@rakazo/db";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveStoreSubscriptionError } from "./admin-command.js";
import { deleteOperatorAccount, operatorAccountDeletionPreflight } from "./account-delete.js";

const mocks = vi.hoisted(() => ({
  adminBillingProvider: vi.fn<() => unknown>(),
  ownedBillingAccounts: vi.fn(),
  personalOrganizationIds: vi.fn(),
  activeStoreSubscriptionRequiringConfirm: vi.fn(),
  accountDeletionHooks: vi.fn(() => ({
    beforeDeleteUser: vi.fn(async () => {}),
    afterDeleteUser: vi.fn(async () => {}),
  })),
  createBillingService: vi.fn(() => ({})),
}));

vi.mock("./billing-provider.js", () => ({
  adminBillingProvider: mocks.adminBillingProvider,
}));

vi.mock("../../auth/session-hooks.js", () => ({
  accountDeletionHooks: mocks.accountDeletionHooks,
}));

vi.mock("../../billing/billing.js", () => ({
  createBillingService: mocks.createBillingService,
}));

vi.mock("../../auth/user-devices.js", () => ({
  revokeUserDevices: vi.fn(async () => {}),
}));

vi.mock("@rakazo/adapters", () => {
  class Closable {
    async close() {}
    async stop() {}
  }
  return {
    PostgresRealtimeFanout: Closable,
    RunStarter: Closable,
    RunJobPublisher: Closable,
    GraphileJobPublisher: Closable,
    createRunSandbox: vi.fn(async () => ({})),
    configuredMessaging: vi.fn(() => ({ installations: [] })),
    createMeetingServices: vi.fn(async () => ({ meetings: {}, calendar: {} })),
    createPushDelivery: vi.fn(async () => ({ pushTokens: {}, workActivities: {} })),
    createAgentHomeStore: vi.fn(),
    createArtifactStore: vi.fn(),
    SpaceMemoryProviderResolver: class {},
    UserDevices: class {},
    userDeviceForwardSecret: vi.fn(() => "secret"),
    machineCleanupRecords: vi.fn(() => ({})),
    isComposioEnabled: vi.fn(() => false),
    scheduleComposioAccountPurge: vi.fn(),
  };
});

vi.mock("@rakazo/db", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ownedBillingAccounts: mocks.ownedBillingAccounts,
  personalOrganizationIds: mocks.personalOrganizationIds,
  activeStoreSubscriptionRequiringConfirm: mocks.activeStoreSubscriptionRequiringConfirm,
  fullMembershipOrganizationIds: vi.fn(async () => []),
  recordSecurityEvent: vi.fn(async () => {}),
  recordAuditEvent: vi.fn(async () => {}),
  clearAccountIdentity: vi.fn(async () => {}),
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

describe("deleteOperatorAccount", () => {
  it("wires the billing provider into account deletion hooks", async () => {
    const billingProvider = { describe: () => ({ id: "stripe" }) };
    mocks.adminBillingProvider.mockReturnValue(billingProvider);
    mocks.accountDeletionHooks.mockClear();
    mocks.createBillingService.mockClear();

    const prisma = {
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({ user: { deleteMany: vi.fn(async () => ({ count: 0 })) } }),
      ),
    } as unknown as PrismaClient;

    await deleteOperatorAccount(
      {
        env: {
          wakeupDriver: "graphile",
          realtimeDatabaseUrl: "postgres://rt",
          sandboxProvider: "fake",
          sandboxOptions: {},
          dataDir: "/tmp",
          webOrigin: "https://example.test",
          encryptionKey: "key",
          deploymentModelConfigured: false,
          messagingOpenSignup: false,
        } as never,
        pool: {} as never,
        prisma,
        secrets: {} as never,
        apiUrl: "https://api.example.test",
        signal: new AbortController().signal,
      },
      "user_fixture",
    );

    expect(mocks.createBillingService).toHaveBeenCalledWith(
      expect.objectContaining({ provider: billingProvider }),
    );
    expect(mocks.accountDeletionHooks).toHaveBeenCalledWith(
      expect.objectContaining({ billing: expect.anything() }),
    );
  });
});