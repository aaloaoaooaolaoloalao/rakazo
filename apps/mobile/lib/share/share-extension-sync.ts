import Constants from "expo-constants";
import type { Directory } from "expo-file-system";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { snapshotSessionToken } from "../api/session";
import type { ShareComposerTarget } from "./share-composer-targets";
import { dedupeShareTargets } from "./share-composer-targets";

/** Read by the iOS share extension. Not the keychain: the extension cannot see expo-secure-store. */
export const SHARE_COMPOSER_FILE = "share-composer.json";

const DEFAULT_IOS_SHARE_APP_GROUP = "group.com.rakazo.app";

export type { ShareComposerTarget };

export type ShareComposerDocument = {
  apiBase: string;
  spaceId: string | null;
  userId: string;
  targets: ShareComposerTarget[];
};

function shareContainer(): Directory | null {
  if (Platform.OS !== "ios") return null;
  try {
    const configured = Constants.expoConfig?.extra?.iosAppGroup;
    const group =
      typeof configured === "string" && configured.trim()
        ? configured.trim()
        : DEFAULT_IOS_SHARE_APP_GROUP;
    const containers = Paths.appleSharedContainers;
    return containers[group] ?? Object.values(containers)[0] ?? null;
  } catch {
    return null;
  }
}

/** Writes the session and recipient catalog the share sheet sends with, or removes it. */
export async function writeShareComposer(document: ShareComposerDocument | null): Promise<void> {
  const dir = shareContainer();
  if (!dir) return;
  const file = new File(dir, SHARE_COMPOSER_FILE);
  try {
    if (!document) {
      if (file.exists) file.delete();
      return;
    }
    const token = await snapshotSessionToken();
    if (!token.ok || !token.value) {
      if (file.exists) file.delete();
      return;
    }
    const body = JSON.stringify({
      apiBase: document.apiBase.replace(/\/$/, ""),
      token: token.value,
      spaceId: document.spaceId,
      userId: document.userId,
      targets: dedupeShareTargets(document.targets),
    });
    await file.write(body);
  } catch {
    // The sheet keeps the last catalog it could read.
  }
}

export function clearShareComposer(): void {
  const dir = shareContainer();
  if (!dir) return;
  try {
    const file = new File(dir, SHARE_COMPOSER_FILE);
    if (file.exists) file.delete();
  } catch {
    // Sign-out still finishes when the share catalog cannot be removed.
  }
}
