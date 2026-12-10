import type { TransactionalEmail, TransactionalEmailProvider } from "@rakazo/adapter-kit";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Hebrew notice that an operator permanently deleted the account; reason is optional and escaped in HTML. */
export function buildAccountDeletionNotifyEmail(
  to: string,
  reason?: string,
): TransactionalEmail {
  const trimmed = reason?.trim();
  const subject = "חשבון SparkAI שלך נמחק";
  const intro = "חשבון SparkAI שלך נמחק לצמיתות.";
  const reasonText = trimmed ? `\n\nסיבה:\n${trimmed}` : "";
  const text = `${intro}${reasonText}\n\nאם זו טעות, פנו לתמיכה.`;
  const reasonHtml = trimmed
    ? `<p><strong>סיבה:</strong></p><p>${escapeHtml(trimmed).replaceAll("\n", "<br />")}</p>`
    : "";
  const html = `<!DOCTYPE html><html lang="he" dir="rtl"><body><p>${intro}</p>${reasonHtml}<p>אם זו טעות, פנו לתמיכה.</p></body></html>`;
  return { to, subject, text, html };
}

export async function sendAccountDeletionNotifyEmail(deps: {
  email?: TransactionalEmailProvider;
  onEmailError?: (error: unknown) => void;
  to: string;
  reason?: string;
}): Promise<boolean> {
  if (!deps.email) return false;
  try {
    await deps.email.send(buildAccountDeletionNotifyEmail(deps.to, deps.reason));
    return true;
  } catch (error) {
    deps.onEmailError?.(error);
    return false;
  }
}