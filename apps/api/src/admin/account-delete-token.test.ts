import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readAccountDeleteAdminToken, readAdminAllowedIps } from "./account-delete-token.js";

describe("readAccountDeleteAdminToken", () => {
  it("requires a long token from env or file", async () => {
    expect(readAccountDeleteAdminToken({})).toBeUndefined();
    expect(
      readAccountDeleteAdminToken({ ACCOUNT_DELETE_ADMIN_TOKEN: "short" }),
    ).toBeUndefined();
    const token = "0123456789abcdef0123456789abcdef";
    expect(readAccountDeleteAdminToken({ ACCOUNT_DELETE_ADMIN_TOKEN: token })).toBe(token);

    const dir = await mkdtemp(join(tmpdir(), "rakazo-admin-token-"));
    const file = join(dir, "token");
    await writeFile(file, `  ${token}  \n`);
    expect(
      readAccountDeleteAdminToken({ ACCOUNT_DELETE_ADMIN_TOKEN_FILE: file }),
    ).toBe(token);
    expect(() =>
      readAccountDeleteAdminToken({
        ACCOUNT_DELETE_ADMIN_TOKEN: token,
        ACCOUNT_DELETE_ADMIN_TOKEN_FILE: file,
      }),
    ).toThrow(/not both/);
  });

  it("parses ADMIN_ALLOWED_IPS", () => {
    expect(readAdminAllowedIps({})).toBeUndefined();
    expect(readAdminAllowedIps({ ADMIN_ALLOWED_IPS: " 203.0.113.1 , 198.51.100.2 " })).toEqual(
      new Set(["203.0.113.1", "198.51.100.2"]),
    );
  });
});