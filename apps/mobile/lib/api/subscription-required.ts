import { SUBSCRIPTION_REQUIRED_CODE } from "@rakazo/core";

const listeners = new Set<() => void>();

/** Runs when the server refuses new work because the account has no active subscription. */
export function subscribeSubscriptionRequired(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function noticeSubscriptionRequired(code: unknown) {
  if (code === SUBSCRIPTION_REQUIRED_CODE) for (const listener of listeners) listener();
}
