import * as SecureStore from "expo-secure-store";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearKeychainOnFreshInstall } from "./fresh-install.js";

const disk = vi.hoisted(() => ({ files: new Set<string>() }));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(async () => undefined),
}));
vi.mock("expo-file-system", () => ({
  Paths: { document: "doc" },
  File: class {
    name: string;
    constructor(_dir: string, name: string) {
      this.name = name;
    }
    get exists() {
      return disk.files.has(this.name);
    }
    create() {
      disk.files.add(this.name);
    }
  },
  Directory: class {
    list() {
      return [...disk.files].map((name) => ({ name }));
    }
  },
}));

describe("clearKeychainOnFreshInstall", () => {
  beforeEach(() => {
    disk.files.clear();
    vi.mocked(SecureStore.deleteItemAsync).mockClear();
    vi.mocked(SecureStore.getItemAsync).mockResolvedValue(null);
  });

  it("wipes account keys on a fresh install and marks it", async () => {
    await clearKeychainOnFreshInstall();
    const deleted = vi.mocked(SecureStore.deleteItemAsync).mock.calls.map(([key]) => key);
    expect(deleted).toContain("rakazo.session_token");
    expect(deleted).toContain("spark.onboarding.draft");
    expect(disk.files.has("install-marker-v1")).toBe(true);
  });

  it("only marks an update, keeping the session", async () => {
    disk.files.add("composer-drafts-v1");
    await clearKeychainOnFreshInstall();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
    expect(disk.files.has("install-marker-v1")).toBe(true);
  });

  it("does nothing once marked", async () => {
    disk.files.add("install-marker-v1");
    await clearKeychainOnFreshInstall();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });
});
