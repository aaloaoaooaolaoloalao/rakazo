type WebBrowser = typeof import("expo-web-browser");
let webBrowser: WebBrowser | null = null;

/**
 * Opens a connection's page (a sign-in, an install) in the in-app browser, so the app is never
 * left for Safari. Resolves when the page closes, whether the person closed it or the app did.
 */
export async function openConnectionPage(url: string) {
  // Deferred, as other sign-ins are, so an older binary without the module fails with a message.
  webBrowser ??= await import("expo-web-browser");
  // No page sends people back to this address: the page closes when they close it or it is done.
  return webBrowser.openAuthSessionAsync(url, "rakazo://integrations");
}

export function closeConnectionPage() {
  webBrowser?.dismissAuthSession();
}
