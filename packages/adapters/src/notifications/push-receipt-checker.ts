import type { BackgroundJobPayloads } from "@rakazo/adapter-kit";
import { RoutedPushProvider } from "../apns.js";
import { ExpoPushProvider } from "./expo-push.js";

export interface PushReceiptChecker {
  checkReceipt(receipt: BackgroundJobPayloads["push.receipt"]): Promise<void>;
}

/** Resolves the Expo receipt worker from the server's routed push provider. */
export function pushReceiptChecker(notifications: unknown): PushReceiptChecker | undefined {
  if (notifications instanceof ExpoPushProvider) return notifications;
  if (notifications instanceof RoutedPushProvider) return notifications;
  return undefined;
}