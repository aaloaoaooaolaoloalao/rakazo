import { t } from "@lingui/core/macro";
import { bestEffort } from "@rakazo/logging/best-effort";
import * as SecureStore from "expo-secure-store";
import { Alert } from "react-native";
import { currentApiBase } from "../api/api";
import { usesCustomApiBase } from "../api/endpoint";
import { openExternalUrl } from "../platform/open-url";

const ASKED_KEY = "rakazo.self-hosted-support-asked";
// Redirects on the website, so the payment pages can change without an app release.
const SUPPORTER_PATH = "/supporter";
const PRIORITY_SUPPORT_PATH = "/priority-support";

function billingWebUrl(path: string): string {
  const base = currentApiBase()
    .replace(/\/api\/?$/, "")
    .replace(/\/$/, "");
  return `${base}${path}`;
}

let asked = false;

export function selfHosted(): boolean {
  return usesCustomApiBase(currentApiBase());
}

export function showSelfHostedSupport(): void {
  Alert.alert(
    t`Support SparkAI`,
    t`SparkAI is free to self-host. If you'd like to support it, open billing in the app for help.`,
    [
      {
        text: t`Support for $25 / month`,
        onPress: () => void openExternalUrl(billingWebUrl(SUPPORTER_PATH)),
      },
      {
        text: t`Priority support for $100 / month`,
        onPress: () => void openExternalUrl(billingWebUrl(PRIORITY_SUPPORT_PATH)),
      },
      { text: t`Not now`, style: "cancel" },
    ],
  );
}

/**
 * Asks a self-hosted server's user once per device; Settings keeps the way back. Resolves true
 * when it asked. A failed read leaves the offer for a later inbox visit.
 */
export async function offerSelfHostedSupportOnce(isActive: () => boolean): Promise<boolean> {
  if (asked || !selfHosted()) return false;
  asked = true;
  const stored = await bestEffort(
    "self-hosted support read",
    SecureStore.getItemAsync(ASKED_KEY).then((value) => value ?? ""),
  );
  if (stored === "1") return false;
  if (stored === undefined || !isActive()) {
    asked = false;
    return false;
  }
  showSelfHostedSupport();
  // A failed save only means asking once more after a restart.
  await bestEffort("self-hosted support save", SecureStore.setItemAsync(ASKED_KEY, "1"));
  return true;
}

/** Test-only: forget the in-process offer. */
export function resetSelfHostedSupportForTests(): void {
  asked = false;
}
