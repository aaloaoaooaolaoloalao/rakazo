import { describe, expect, it, vi } from "vitest";
import { RoutedPushProvider } from "../apns.js";
import { ExpoPushProvider } from "./expo-push.js";
import { pushReceiptChecker } from "./push-receipt-checker.js";
import { MemoryPushTokenStore } from "./push-token-store.test-support.js";

describe("pushReceiptChecker", () => {
  it("forwards receipt checks from RoutedPushProvider to Expo", async () => {
    const tokens = new MemoryPushTokenStore();
    const expo = new ExpoPushProvider(tokens);
    const routed = new RoutedPushProvider(expo, tokens);
    const checkReceipt = vi.spyOn(expo, "checkReceipt").mockResolvedValue(undefined);

    expect(pushReceiptChecker(routed)).toBe(routed);
    await pushReceiptChecker(routed)?.checkReceipt({
      userId: "user-1",
      ticketId: "ticket-1",
      tokenDigest: "digest",
    });

    expect(checkReceipt).toHaveBeenCalledWith({
      userId: "user-1",
      ticketId: "ticket-1",
      tokenDigest: "digest",
    });
  });

  it("returns Expo directly when it is not routed", () => {
    const tokens = new MemoryPushTokenStore();
    const expo = new ExpoPushProvider(tokens);
    expect(pushReceiptChecker(expo)).toBe(expo);
    expect(pushReceiptChecker({ send: async () => undefined })).toBeUndefined();
  });
});