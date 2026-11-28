import * as SecureStore from "expo-secure-store";
import { rpc } from "../api/api";

const KEY_PREFIX = "spark.onboarding.seen.";

function key(userId: string) {
  return `${KEY_PREFIX}${userId}`;
}

export async function onboardingWasSeen(userId: string): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(key(userId))) === "1";
  } catch {
    return false;
  }
}

export async function markOnboardingSeen(userId: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(key(userId), "1");
  } catch {
    // The in-memory route still leaves; the next launch may show onboarding again.
  }
}

/**
 * Spark sign-in opens onboarding once, and never for an account that already has agents.
 * A roster that cannot be read stays on the home path so sign-in is not trapped.
 */
export async function shouldShowSparkOnboarding(userId: string): Promise<boolean> {
  if (await onboardingWasSeen(userId)) return false;
  let bots: unknown;
  try {
    bots = await rpc("bots/list", undefined);
  } catch {
    return false;
  }
  if (Array.isArray(bots) && bots.length > 0) {
    await markOnboardingSeen(userId);
    return false;
  }
  return true;
}
