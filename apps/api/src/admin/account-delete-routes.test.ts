import type { TransactionalEmail, TransactionalEmailProvider } from "@rakazo/adapter-kit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountDeleteAdminRoutes } from "./account-delete-routes.js";

const TOKEN = "test-account-delete-admin-token-0123456789abcdef";
const PATH = "/api/admin/accounts/delete";

const { deleteOperatorAccount, activeStoreSubscriptionRequiringConfirm } = vi.hoisted(() => ({
  deleteOperatorAccount: vi.fn(async () => {}),
  activeStoreSubscriptionRequiringConfirm: vi.fn(async () => null),
}));

vi.mock("../cli/admin/account-delete.js", () => ({
  deleteOperatorAccount,
}));

vi.mock("@rakazo/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@rakazo/db")>();
  return {
    ...actual,
    assertNoOwnedOrganizationWithMembers: vi.fn(async () => {}),
    activeStoreSubscriptionRequiringConfirm,
  };
});

describe("account delete admin route notifications", () => {
  beforeEach(() => {
    deleteOperatorAccount.mockClear();
    activeStoreSubscriptionRequiringConfirm.mockReset();
    activeStoreSubscriptionRequiringConfirm.mockResolvedValue(null);
  });

  const app = (email?: TransactionalEmailProvider) => {
    const routes = accountDeleteAdminRoutes({
      prisma: {
        user: {
          findUnique: vi.fn(async () => ({ id: "user-1", email: "person@example.test" })),
        },
      } as never,
      secrets: {} as never,
      env: { apiUrl: "https://app.example.test" } as never,
      pool: {} as never,
      clientIp: () => "203.0.113.8",
      token: TOKEN,
      email,
    });
    return routes;
  };

  const post = (hono: ReturnType<typeof app>, body: Record<string, unknown>) =>
    hono.request(PATH, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TOKEN}`,
        "content-type": "application/json",
        "x-forwarded-proto": "https",
      },
      body: JSON.stringify(body),
    });

  let sent: TransactionalEmail[] = [];
  let email: TransactionalEmailProvider;

  beforeEach(() => {
    sent = [];
    email = {
      send: vi.fn(async (message: TransactionalEmail) => {
        sent.push(message);
      }),
      describe: () => ({ id: "test" }),
    } as unknown as TransactionalEmailProvider;
  });

  it("skips mail when notifyEmail is false or omitted", async () => {
    const routes = app(email);
    const base = { userId: "user-1", email: "person@example.test", confirm: true as const };

    expect(await (await post(routes, base)).json()).toEqual({
      ok: true,
      deletedUserId: "user-1",
    });
    expect(
      await (await post(routes, { ...base, notifyEmail: false })).json(),
    ).toEqual({ ok: true, deletedUserId: "user-1" });
    expect(sent).toHaveLength(0);
  });

  it("sends Hebrew mail after a successful delete when notifyEmail is true", async () => {
    const routes = app(email);
    const response = await post(routes, {
      userId: "user-1",
      email: "person@example.test",
      confirm: true,
      notifyEmail: true,
      reason: "policy",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      deletedUserId: "user-1",
      emailSent: true,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("person@example.test");
    expect(sent[0]?.subject).toContain("SparkAI");
    expect(sent[0]?.text).toContain("policy");
  });

  it("returns active_subscription when a store subscription still bills", async () => {
    const endsAt = new Date("2027-03-01T00:00:00Z");
    activeStoreSubscriptionRequiringConfirm.mockResolvedValue({
      status: "active",
      currentPeriodEndsAt: endsAt,
    });
    const routes = app();
    const response = await post(routes, {
      userId: "user-1",
      email: "person@example.test",
      confirm: true,
    });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: "active_subscription",
      subscription: { status: "active", currentPeriodEndsAt: endsAt.toISOString() },
    });
    expect(deleteOperatorAccount).not.toHaveBeenCalled();
  });

  it("deletes when confirmActiveSubscription is set", async () => {
    activeStoreSubscriptionRequiringConfirm.mockResolvedValue({
      status: "active",
      currentPeriodEndsAt: new Date("2027-03-01T00:00:00Z"),
    });
    const routes = app();
    const response = await post(routes, {
      userId: "user-1",
      email: "person@example.test",
      confirm: true,
      confirmActiveSubscription: true,
    });
    expect(response.status).toBe(200);
    expect(deleteOperatorAccount).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      { confirmActiveSubscription: true },
    );
  });

  it("keeps the delete when notification delivery fails", async () => {
    const failing: TransactionalEmailProvider = {
      send: vi.fn(async () => {
        throw new Error("delivery failed");
      }),
      describe: () => ({ id: "test" }),
    } as unknown as TransactionalEmailProvider;
    const routes = app(failing);
    const response = await post(routes, {
      userId: "user-1",
      email: "person@example.test",
      confirm: true,
      notifyEmail: true,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      deletedUserId: "user-1",
      emailSent: false,
    });
    expect(deleteOperatorAccount).toHaveBeenCalledOnce();
  });
});