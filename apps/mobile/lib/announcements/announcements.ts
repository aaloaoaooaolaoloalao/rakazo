import type { LocalizedText } from "@rakazo/contracts";
import { useQuery } from "@tanstack/react-query";
import { useLiveStream } from "../api/roster-signals";
import { accountRpcQuery, queryClient } from "../query/query";

/** The operator's text in the app's language, or in the other one when it was written in only one. */
export function localizedText(text: LocalizedText, locale: string): string {
  const hebrew = locale.startsWith("he");
  return (hebrew ? (text.he ?? text.en) : (text.en ?? text.he)) ?? "";
}

/**
 * The banners and restriction for the signed-in account. Read once, again when the app returns
 * to the foreground, and when the live stream signals an announcement or a refused request.
 */
export function useActiveAnnouncements(enabled: boolean) {
  // Held open here so a lifted block or a new banner arrives whatever screen is showing.
  useLiveStream(enabled);
  return useQuery({ ...accountRpcQuery("announcements/active"), enabled }, queryClient).data;
}
