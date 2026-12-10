import { readFileSync } from "node:fs";

const MIN_LENGTH = 32;

function optional(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

/**
 * Bearer credential for `POST /api/admin/accounts/delete`. Unset, too short, or unreadable
 * `_FILE` means the route is not mounted.
 */
export function readAccountDeleteAdminToken(source: NodeJS.ProcessEnv = process.env): string | undefined {
  const inline = optional(source.ACCOUNT_DELETE_ADMIN_TOKEN);
  const file = optional(source.ACCOUNT_DELETE_ADMIN_TOKEN_FILE);
  if (inline && file) {
    throw new Error("Set ACCOUNT_DELETE_ADMIN_TOKEN or ACCOUNT_DELETE_ADMIN_TOKEN_FILE, not both");
  }
  let value = inline;
  if (!value && file) {
    try {
      value = readFileSync(file, "utf8").trim();
    } catch (cause) {
      throw new Error("ACCOUNT_DELETE_ADMIN_TOKEN_FILE could not be read", { cause });
    }
  }
  if (!value || value.length < MIN_LENGTH || /\s/.test(value)) return undefined;
  return value;
}

/** Comma- or whitespace-separated client IPs that may call the delete endpoint; empty allows all. */
export function readAdminAllowedIps(source: NodeJS.ProcessEnv = process.env): Set<string> | undefined {
  const raw = optional(source.ADMIN_ALLOWED_IPS);
  if (!raw) return undefined;
  const ips = raw.split(/[\s,]+/).filter(Boolean);
  return ips.length ? new Set(ips) : undefined;
}