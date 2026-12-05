import type { BackgroundJobHandlers } from "@rakazo/adapter-kit";
import { composioAccountPurgeJob, composioAccountPurgeJobKey } from "@rakazo/adapter-kit";
import type { PrismaClient } from "@rakazo/db";
import { describe, expect, it, vi } from "vitest";
import { ComposioConnector } from "../providers/integration/composio/composio-connector.js";
import { FakeComposioClient as FakeClient } from "../providers/integration/composio/composio-fake.js";
import { InMemoryJobQueue } from "../runs/wakeups/wakeup.js";
import {
  composioEntityIdsForAccountDeletion,
  retryComposioAccountPurge,
  scheduleComposioAccountPurge,
} from "./composio-account-purge.js";

function connector(fake: FakeClient) {
  return new ComposioConnector({ client: fake, apiKey: "fake-key-for-http-fallback" });
}

describe("composioEntityIdsForAccountDeletion", () => {
  it("includes the user id and each personal organization entity", async () => {
    const prisma = {
      member: {
        findMany: vi.fn(async () => [
          {
            organizationId: "org-1",
            organization: {
              members: [
                { userId: "user-1", role: "owner" },
                { userId: "guest-1", role: "guest" },
              ],
            },
          },
          {
            organizationId: "org-2",
            organization: {
              members: [
                { userId: "user-1", role: "owner" },
                { userId: "member-1", role: "member" },
              ],
            },
          },
        ]),
      },
    };

    await expect(
      composioEntityIdsForAccountDeletion(prisma as unknown as Pick<PrismaClient, "member">, "user-1"),
    ).resolves.toEqual([
      "user-1",
      "organization:org-1",
    ]);
  });
});

describe("scheduleComposioAccountPurge", () => {
  it("enqueues a purge job with every Composio entity id for the user", async () => {
    const enqueued: unknown[] = [];
    const prisma = {
      member: { findMany: vi.fn(async () => []) },
    };
    await scheduleComposioAccountPurge(
      {
        prisma: prisma as unknown as Pick<PrismaClient, "member">,
        jobs: {
          enqueue: vi.fn(async (job) => {
            enqueued.push(job);
          }),
        },
      },
      "user-1",
    );
    expect(enqueued).toEqual([
      composioAccountPurgeJob({ userId: "user-1", entityIds: ["user-1"] }),
    ]);
  });
});

describe("retryComposioAccountPurge", () => {
  it("purges every entity id in the payload", async () => {
    const fake = new FakeClient();
    fake.connect("user-1", "GMAIL");
    fake.connect("organization:org-1", "SLACK");
    const composio = connector(fake);
    const purge = vi.spyOn(composio, "purgeComposioEntity");

    await retryComposioAccountPurge(composio, {
      userId: "user-1",
      entityIds: ["user-1", "organization:org-1"],
    });

    expect(purge.mock.calls.map(([entityId]) => entityId)).toEqual(["user-1", "organization:org-1"]);
  });

  it("rejects when listing accounts fails so the queue retries", async () => {
    const fake = new FakeClient();
    fake.failAccountList = true;

    await expect(
      retryComposioAccountPurge(connector(fake), {
        userId: "user-1",
        entityIds: ["user-1"],
      }),
    ).rejects.toThrow(/listing unavailable/);
  });
});

describe("account.composio-purge job", () => {
  it("rejects on a Composio outage so Graphile can retry, then succeeds when listing works", async () => {
    const fake = new FakeClient();
    const composio = connector(fake);
    const payload = { userId: "user-1", entityIds: ["user-1"] };
    const gmail = fake.connect("user-1", "GMAIL");
    let listCalls = 0;
    const list = fake.connectedAccounts.list.bind(fake.connectedAccounts);
    vi.spyOn(fake.connectedAccounts, "list").mockImplementation(async (query) => {
      listCalls += 1;
      if (listCalls === 1) throw new Error("connected account listing unavailable");
      return list(query);
    });

    await expect(retryComposioAccountPurge(composio, payload)).rejects.toThrow(/listing unavailable/);
    await retryComposioAccountPurge(composio, payload);

    expect(listCalls).toBe(2);
    expect(fake.providerRevokes).toEqual([gmail]);
    expect(fake.deletedWithRevokeOnDelete).toEqual([gmail]);
  });

  it("runs through the job queue handler", async () => {
    const fake = new FakeClient();
    const composio = connector(fake);
    const gmail = fake.connect("user-1", "GMAIL");
    const queue = new InMemoryJobQueue();
    void queue.start({
      "account.composio-purge": (jobPayload) => retryComposioAccountPurge(composio, jobPayload),
    } as BackgroundJobHandlers);
    await queue.enqueue(composioAccountPurgeJob({ userId: "user-1", entityIds: ["user-1"] }));
    await queue.awaitIdle();

    expect(fake.providerRevokes).toEqual([gmail]);
    expect(queue.keyedJob(composioAccountPurgeJobKey("user-1"))).toBeUndefined();
    expect(queue.failureCounts()).toEqual([]);
  });
});