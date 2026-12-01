import * as SecureStore from "expo-secure-store";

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

export async function clearOnboardingSeen(userId: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key(userId));
  } catch {
    // The route still opens. The flag may remain for the next launch.
  }
}

/** The first open for this account, until the flow finishes or is left at the end. */
export async function shouldShowSparkOnboarding(userId: string): Promise<boolean> {
  return !(await onboardingWasSeen(userId));
}
