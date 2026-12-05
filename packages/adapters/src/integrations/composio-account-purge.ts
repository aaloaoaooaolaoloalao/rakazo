import type { BackgroundJob, BackgroundJobAttempt, BackgroundJobPayloads, JobPublisher } from "@rakazo/adapter-kit";
import { composioAccountPurgeJob } from "@rakazo/adapter-kit";
import type { PrismaClient } from "@rakazo/db";
import { personalOrganizationIds } from "@rakazo/db";
import { getLogger } from "@rakazo/logging";
import type { ComposioProvider } from "../providers/integration/composio/composio-connector.js";

export type ComposioAccountPurge = BackgroundJobPayloads["account.composio-purge"];

/** Every Composio user id mapped from a Rakazo account about to be deleted. */
export async function composioEntityIdsForAccountDeletion(
  prisma: Pick<PrismaClient, "member">,
  userId: string,
): Promise<string[]> {
  const organizationIds = await personalOrganizationIds(prisma, userId);
  const entityIds = new Set<string>([userId]);
  for (const organizationId of organizationIds) entityIds.add(`organization:${organizationId}`);
  return [...entityIds];
}

export async function scheduleComposioAccountPurge(
  deps: {
    prisma: Pick<PrismaClient, "member">;
    jobs: Pick<JobPublisher, "enqueue">;
  },
  userId: string,
): Promise<BackgroundJob | undefined> {
  const entityIds = await composioEntityIdsForAccountDeletion(deps.prisma, userId);
  const job = composioAccountPurgeJob({ userId, entityIds });
  await deps.jobs.enqueue(job);
  return job;
}

/**
 * Durable Composio teardown for a deleted account. Rejects when listing accounts fails so the
 * queue retries; per-account revoke, delete and trigger removal treat 404 as already gone.
 */
export async function retryComposioAccountPurge(
  composio: ComposioProvider,
  payload: ComposioAccountPurge,
  attempt?: BackgroundJobAttempt,
): Promise<void> {
  try {
    for (const entityId of payload.entityIds) {
      await composio.purgeComposioEntity(entityId);
    }
    getLogger().info("account.delete.composio_purge_succeeded", {
      "user.id": payload.userId,
      "composio.entity_count": payload.entityIds.length,
    });
  } catch (error) {
    if (attempt && attempt.number >= attempt.max) {
      getLogger().error("account.delete.composio_purge_exhausted", error, {
        "user.id": payload.userId,
        "composio.entity_count": payload.entityIds.length,
      });
    }
    throw error;
  }
}