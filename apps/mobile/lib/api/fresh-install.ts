import * as SecureStore from "expo-secure-store";
import { serverSessionKey } from "./server-sessions";

/** Lives in the app's documents folder: removed with the app, kept by an update. */
const MARKER = "install-marker-v1";

/** SecureStore keys holding a session or account state; the Keychain keeps them after uninstall. */
const ACCOUNT_KEYS = [
  "rakazo.session_token",
  "rakazo.integrations-scope",
  "rakazo.saved_servers",
  "rakazo.server_headers",
  "rakazo.org_spaces",
  "rakazo.space_id",
  "rakazo.api_base",
  "rakazo.artifact-cache-session",
  "rakazo.signed-in-before",
  "rakazo.paired_phone",
  "rakazo.call-device",
  "rakazo.last_bot_id",
  "rakazo.last_bot_space_id",
  "spark.onboarding.draft",
];

async function savedServerBases(): Promise<string[]> {
  try {
    const parsed: unknown = JSON.parse(
      (await SecureStore.getItemAsync("rakazo.saved_servers")) ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item: { apiBase?: unknown }) =>
      typeof item?.apiBase === "string" ? [item.apiBase] : [],
    );
  } catch {
    return [];
  }
}

/**
 * The Keychain survives deleting the app, so a reinstall would stay signed in. A missing marker
 * means a first launch: with other files already in documents it is an update (just mark it),
 * otherwise it is a fresh install and the stored account state is wiped. Never throws; if the
 * marker cannot be read, nothing is wiped.
 */
export async function clearKeychainOnFreshInstall(): Promise<void> {
  try {
    // Loaded here so a host without the native module just skips the check.
    const { Directory, File, Paths } = await import("expo-file-system");
    const marker = new File(Paths.document, MARKER);
    if (marker.exists) return;
    const documents = new Directory(Paths.document);
    const isUpdate = documents.list().some((entry) => entry.name !== MARKER);
    if (!isUpdate) {
      const bases = await savedServerBases();
      const keys = [...ACCOUNT_KEYS, ...bases.map(serverSessionKey)];
      await Promise.all(keys.map((key) => SecureStore.deleteItemAsync(key).catch(() => undefined)));
    }
    marker.create();
  } catch {
    // Unreadable storage must never sign anyone out.
  }
}
