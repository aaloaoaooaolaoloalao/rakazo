import {
  configuredMessaging,
  createAgentHomeStore,
  createArtifactStore,
  createMeetingServices,
  createPushDelivery,
  createRunSandbox,
  GraphileJobPublisher,
  machineCleanupRecords,
  PostgresRealtimeFanout,
  RunJobPublisher,
  RunStarter,
  isComposioEnabled,
  scheduleComposioAccountPurge,
  SpaceMemoryProviderResolver,
  UserDevices,
  userDeviceForwardSecret,
} from "@rakazo/adapters";
import {
  activeStoreSubscriptionRequiringConfirm,
  assertNoOwnedOrganizationWithMembers,
  clearAccountIdentity,
  createThreadEvents,
  departingStripeBillingAccounts,
  fullMembershipOrganizationIds,
  ownedBillingAccounts,
  personalOrganizationIds,
  recordAuditEvent,
  recordSecurityEvent,
} from "@rakazo/db";
import { bestEffort, getLogger } from "@rakazo/logging";
import { accountDeletionHooks } from "../../auth/session-hooks.js";
import { revokeUserDevices } from "../../auth/user-devices.js";
import { createBillingService } from "../../billing/billing.js";
import { adminEmail, findAdminAccount } from "./account-target.js";
import type { AdminCommand, AdminContext } from "./admin-command.js";
import { ActiveStoreSubscriptionError, AdminCommandError } from "./admin-command.js";
import { adminBillingProvider } from "./billing-provider.js";

export type DeleteOperatorAccountOptions = {
  confirmActiveSubscription?: boolean;
};

export const accountDeleteCommand: AdminCommand = {
  path: ["account", "delete"],
  usage: "<email> [--confirm] [--confirm-active-subscription]",
  flags: ["confirm", "confirm-active-subscription"],
  parse: ([address, ...extra], flags) => {
    const email = adminEmail(address);
    if (!email || extra.length) return null;
    return async (context) => {
      const user = await findAdminAccount(context.prisma, email);
      await assertNoOwnedOrganizationWithMembers(context.prisma, user.id);
      if (!flags.confirm)
        return {
          text: `Add --confirm to permanently delete the account for ${user.email} (${user.id}).`,
          json: { userId: user.id, deleted: false },
        };
      await deleteOperatorAccount(context, user.id, {
        confirmActiveSubscription: flags["confirm-active-subscription"] === true,
      });
      return { text: "Account deleted.", json: { userId: user.id, deleted: true } };
    };
  },
};

export async function operatorAccountDeletionPreflight(
  prisma: AdminContext["prisma"],
  env: AdminContext["env"],
  userId: string,
  options: DeleteOperatorAccountOptions = {},
): Promise<void> {
  if (env.wakeupDriver === "memory")
    throw new AdminCommandError("Account deletion from the CLI requires the database job runner");
  const provider = adminBillingProvider(env);
  if (!provider) {
    const departing = new Set(await personalOrganizationIds(prisma, userId));
    const billing = await ownedBillingAccounts(prisma, userId);
    if (departingStripeBillingAccounts(billing, departing, userId).length > 0)
      throw new AdminCommandError(
        "Configure billing before deleting an account with billing records",
      );
  }
  if (!options.confirmActiveSubscription) {
    const active = await activeStoreSubscriptionRequiringConfirm(prisma, userId);
    if (active) throw new ActiveStoreSubscriptionError(active);
  }
}

export async function deleteOperatorAccount(
  { env, pool, prisma, secrets, useJobs }: AdminContext,
  userId: string,
  options: DeleteOperatorAccountOptions = {},
) {
  await operatorAccountDeletionPreflight(prisma, env, userId, options);
  const provider = adminBillingProvider(env);

  const realtime = new PostgresRealtimeFanout({
    connectionString: env.realtimeDatabaseUrl,
    publisher: pool,
  });
  const starter = new RunStarter(realtime);
  const jobs = new RunJobPublisher(prisma, new GraphileJobPublisher(pool, prisma), starter);
  useJobs?.(jobs);
  try {
    const sandbox = await createRunSandbox(env.sandboxProvider, {
      ...env.sandboxOptions,
      supervisorUrl: env.sandboxSupervisorUrl,
      supervisorToken: env.sandboxSupervisorToken,
      dataDir: env.dataDir,
      prisma,
      secrets,
      unreferencedMachines: machineCleanupRecords(jobs),
    });
    const events = createThreadEvents(prisma, realtime);
    const { installations: messagingInstallations } = configuredMessaging({
      prisma,
      secrets,
      jobs,
      env,
      deploymentModelConfigured: env.deploymentModelConfigured,
      openSignup: env.messagingOpenSignup,
      pollInboundMessages: false,
    });
    const { meetings, calendar: meetingCalendar } = await createMeetingServices({
      prisma,
      jobs,
      events,
      webOrigin: env.webOrigin,
    });
    const { pushTokens, workActivities } = await createPushDelivery({
      prisma,
      jobs,
      encryptionKey: env.encryptionKey,
      expoAccessToken: env.expoAccessToken,
      apnsVoip: env.apnsVoip,
    });
    const hooks = accountDeletionHooks({
      events,
      billing:
        provider && createBillingService({ prisma, provider, realtime, webOrigin: env.webOrigin }),
      pushTokens,
      workActivities,
      spaceDeletion: {
        prisma,
        sandbox,
        jobs,
        dataDir: env.dataDir,
        home: createAgentHomeStore(env.dataDir, prisma, process.env, env.workspaceSaveLimits),
        artifacts: createArtifactStore(env.dataDir, prisma),
        memoryProviders: new SpaceMemoryProviderResolver(prisma, secrets),
        messagingInstallations,
        meetings,
        meetingCalendar,
        secrets,
      },
    });
    const organizationIds = await fullMembershipOrganizationIds(prisma, userId);
    await recordSecurityEvent({
      type: "auth.account.delete_requested",
      userId,
      metadata: { by: "operator" },
    });
    if (isComposioEnabled(env.composioApiKey)) {
      await scheduleComposioAccountPurge({ prisma, jobs }, userId).catch((error) =>
        getLogger().error("account.delete.composio_purge_enqueue_failed", error),
      );
    }
    await hooks.beforeDeleteUser(userId);
    await bestEffort(
      "account deletion device revocation",
      revokeUserDevices(
        {
          prisma,
          devices: new UserDevices({
            prisma,
            forwardSecret: userDeviceForwardSecret(env.encryptionKey),
          }),
        },
        userId,
      ),
    );
    // The user row cascades to authentication accounts and sessions in the same transaction.
    const deleted = await prisma.$transaction(async (tx) => {
      await clearAccountIdentity(tx, userId);
      return tx.user.deleteMany({ where: { id: userId } });
    });
    if (deleted.count) {
      await recordSecurityEvent({
        type: "auth.account.deleted",
        userId,
        metadata: { by: "operator" },
      });
      // The user row took the memberships with it, so address the completion to their
      // organizations explicitly. Guests' account activity stays out of their hosts' logs.
      await Promise.all(
        organizationIds.map((organizationId) =>
          recordAuditEvent({
            action: "auth.account.deleted",
            actor: { type: "system", label: "operator" },
            organizationId,
            target: { type: "user", id: userId },
          }),
        ),
      );
      await hooks.afterDeleteUser(userId);
    }
  } finally {
    await starter.stop();
    await jobs.close();
    await realtime.close();
  }
}
