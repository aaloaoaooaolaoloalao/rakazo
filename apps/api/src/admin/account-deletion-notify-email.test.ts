import type { TransactionalEmail, TransactionalEmailProvider } from "@rakazo/adapter-kit";
import { describe, expect, it } from "vitest";
import {
  buildAccountDeletionNotifyEmail,
  sendAccountDeletionNotifyEmail,
} from "./account-deletion-notify-email.js";

describe("account deletion notify email", () => {
  it("escapes a reason in HTML and omits it when absent", () => {
    const withReason = buildAccountDeletionNotifyEmail("user@example.test", '<script>"x"</script>');
    expect(withReason.text).toContain('<script>"x"</script>');
    expect(withReason.html).toContain("&lt;script&gt;");
    expect(withReason.html).not.toContain("<script>");

    const plain = buildAccountDeletionNotifyEmail("user@example.test");
    expect(plain.text).not.toContain("סיבה:");
    expect(plain.html).not.toContain("סיבה");
  });

  it("reports delivery success and failure without throwing", async () => {
    const sent: unknown[] = [];
    const ok = await sendAccountDeletionNotifyEmail({
      email: {
        send: async (message: TransactionalEmail) => void sent.push(message),
        describe: () => ({ id: "t" }),
      } as unknown as TransactionalEmailProvider,
      to: "user@example.test",
      reason: "policy",
    });
    expect(ok).toBe(true);
    expect(sent).toHaveLength(1);

    const failed = await sendAccountDeletionNotifyEmail({
      email: {
        send: async () => {
          throw new Error("delivery failed");
        },
        describe: () => ({ id: "t" }),
      } as unknown as TransactionalEmailProvider,
      onEmailError: () => {},
      to: "user@example.test",
    });
    expect(failed).toBe(false);
    expect(
      await sendAccountDeletionNotifyEmail({
        to: "user@example.test",
      }),
    ).toBe(false);
  });
});