import { t } from "@lingui/core/macro";
import * as AppleAuthentication from "expo-apple-authentication";
import { signInWithAppleToken } from "./api-auth";

/** Starts the system Apple sheet and signs in with the identity token the server already accepts. */
export async function signInWithApple(): Promise<boolean> {
  if (!(await AppleAuthentication.isAvailableAsync())) throw new Error(t`Could not continue`);
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
    if (!credential.identityToken) throw new Error(t`Could not continue`);
    await signInWithAppleToken(credential.identityToken);
    return true;
  } catch (error) {
    if (error instanceof Error && error.message === "ERR_REQUEST_CANCELED") return false;
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ERR_REQUEST_CANCELED"
    ) {
      return false;
    }
    throw error;
  }
}
