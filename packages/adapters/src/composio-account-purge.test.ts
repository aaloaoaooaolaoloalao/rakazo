import { describe, expect, it, vi } from "vitest";
import { ComposioConnector } from "./providers/integration/composio/composio-connector.js";
import { FakeComposioClient as FakeClient } from "./providers/integration/composio/composio-fake.js";

function connector(fake: FakeClient) {
  return new ComposioConnector({ client: fake, apiKey: "fake-key-for-http-fallback" });
}

function addAccount(fake: FakeClient, userId: string, toolkit: string) {
  const id = `ca_${userId}_${toolkit}_${fake.accounts.length}`;
  fake.accounts.push({
    id,
    userId,
    toolkit: toolkit.toLowerCase(),
    status: "ACTIVE",
  });
  return id;
}

describe("ComposioConnector.purgeComposioEntity", () => {
  it("deletes trigger instances before revoking connected accounts", async () => {
    const fake = new FakeClient();
    const gmail = addAccount(fake, "user-1", "GMAIL");
    fake.triggerInstances.push({ id: "ti_gmail", connectedAccountId: gmail });

    await connector(fake).purgeComposioEntity("user-1");

    expect(fake.deletedTriggerIds).toEqual(["ti_gmail"]);
    expect(fake.accounts).toEqual([]);
  });

  it("treats a missing trigger as already gone", async () => {
    const fake = new FakeClient();
    const gmail = addAccount(fake, "user-1", "GMAIL");
    fake.triggerInstances.push({ id: "ti_missing", connectedAccountId: gmail });
    const deleted = fake.triggerApi.delete.bind(fake.triggerApi);
    vi.spyOn(fake.triggerApi, "delete").mockImplementation(async (triggerId) => {
      const error = Object.assign(new Error("not found"), { status: 404 });
      if (triggerId === "ti_missing") throw error;
      return deleted(triggerId);
    });

    await connector(fake).purgeComposioEntity("user-1");

    expect(fake.accounts).toEqual([]);
  });
});

describe("ComposioConnector.purgeUserConnectedAccounts", () => {
  it("revokes and deletes each connected account for the user", async () => {
    const fake = new FakeClient();
    const gmail = addAccount(fake, "user-1", "GMAIL");
    const github = addAccount(fake, "user-1", "GITHUB");
    addAccount(fake, "user-2", "GMAIL");

    await connector(fake).purgeUserConnectedAccounts("user-1");

    expect(fake.providerRevokes.sort()).toEqual([gmail, github].sort());
    expect(fake.deletedWithRevokeOnDelete.sort()).toEqual([gmail, github].sort());
    expect(fake.accounts.map((account) => account.id)).toEqual([`ca_user-2_GMAIL_2`]);
  });

  it("still deletes when revoke returns 404", async () => {
    const fake = new FakeClient();
    const gmail = addAccount(fake, "user-1", "GMAIL");
    vi.spyOn(fake.connectedAccounts, "revoke").mockImplementation(async () => {
      throw Object.assign(new Error("not found"), { status: 404 });
    });

    await connector(fake).purgeComposioEntity("user-1");

    expect(fake.deletedWithRevokeOnDelete).toEqual([gmail]);
  });

  it("still deletes when revoke returns 409", async () => {
    const fake = new FakeClient();
    const gmail = addAccount(fake, "user-1", "GMAIL");
    vi.spyOn(fake.connectedAccounts, "revoke").mockRejectedValue(
      Object.assign(new Error("conflict"), { status: 409 }),
    );

    await connector(fake).purgeComposioEntity("user-1");

    expect(fake.deletedWithRevokeOnDelete).toEqual([gmail]);
  });

  it("continues when revoke fails for one toolkit", async () => {
    const fake = new FakeClient();
    fake.revokeShouldFailForToolkit = "slack";
    const gmail = addAccount(fake, "user-1", "GMAIL");
    const slack = addAccount(fake, "user-1", "SLACK");

    await connector(fake).purgeUserConnectedAccounts("user-1");

    expect(fake.providerRevokes).toEqual([gmail]);
    expect(fake.deletedWithRevokeOnDelete.sort()).toEqual([gmail, slack].sort());
    expect(fake.accounts).toEqual([]);
  });

  it("is a no-op when the user has no Composio connections", async () => {
    const fake = new FakeClient();
    addAccount(fake, "user-2", "GMAIL");

    await connector(fake).purgeUserConnectedAccounts("user-1");

    expect(fake.providerRevokes).toEqual([]);
    expect(fake.deletedAccountIds).toEqual([]);
    expect(fake.accounts).toHaveLength(1);
  });
});
