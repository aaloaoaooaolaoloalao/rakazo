// @vitest-environment jsdom
import { deferred } from "@rakazo/core/test-async";
import { notifyManager } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { act, useEffect } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StoreSubscriptionSettings } from "../../components/billing/store-subscription-settings";
import { queryClient } from "../query/query";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  alert: vi.fn(),
  restore: vi.fn(),
  manage: vi.fn(),
}));
vi.mock("./store-purchases", () => ({
  manageStoreSubscription: mocks.manage,
  restoreStoreSubscription: mocks.restore,
}));
vi.mock("../layout/side-insets", () => ({ useSideInsets: () => ({}) }));
vi.mock("../i18n/i18n", () => ({ useDateLocale: () => "en-US" }));
vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    useEffect(() => callback(), [callback]);
  },
}));
vi.mock("../api/api", () => ({
  rpc: mocks.rpc,
  currentApiBase: () => "https://app.example.test",
  selectedSpaceId: () => "space-1",
  captureApiRequestContext: async () => ({
    apiBase: "https://app.example.test",
    sessionGeneration: 1,
    headers: {},
  }),
}));
vi.mock("../api/session", () => ({
  currentSessionGeneration: () => 1,
  registerSessionDiskCache: () => {},
}));
vi.mock("../platform/app-foreground", () => ({ useAppForeground: () => true }));
vi.mock("../../components/settings/settings-group", () => ({
  useStackedSettings: () => false,
  SettingsGroup: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  SettingsRow: ({
    title,
    value,
    onPress,
  }: {
    title: string;
    value?: string;
    onPress?: () => void;
  }) =>
    onPress ? (
      <button type="button" onClick={onPress}>
        {title}
      </button>
    ) : (
      <p>
        {title}
        {value == null ? null : ` ${value}`}
      </p>
    ),
}));
vi.mock("react-native", () => ({
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Alert: { alert: mocks.alert },
  StyleSheet: { create: (styles: unknown) => styles },
}));

// Cache updates reach the screen inside act instead of on a later timer.
notifyManager.setScheduler((callback) => callback());

const read = (method: string) => mocks.rpc.mock.calls.filter(([name]) => name === method);
const rows = () => [...container.querySelectorAll("p")].map((row) => row.textContent);
function button(label: string) {
  const match = [...container.querySelectorAll("button")].find((b) => b.textContent === label);
  if (!match) throw new Error(`Missing ${label}`);
  return match;
}

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  queryClient.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function render() {
  await act(async () => root.render(<StoreSubscriptionSettings />));
}

it("shows the subscription the server stored", async () => {
  mocks.rpc.mockImplementation(async (method: string) => {
    if (method === "billing/storeSubscription")
      return { active: true, trial: true, willRenew: false, expiresAt: "2027-02-01T12:00:00.000Z" };
    throw new Error(`Unexpected ${method}`);
  });
  await render();
  await vi.waitFor(() => expect(rows()).toContain("Status Free trial"));
  expect(rows().some((row) => row?.startsWith("Ends "))).toBe(true);
  expect(button("Manage subscription")).toBeTruthy();
});

it("reads no stored subscription as not subscribed", async () => {
  mocks.rpc.mockImplementation(async (method: string) => {
    if (method === "billing/storeSubscription") return null;
    throw new Error(`Unexpected ${method}`);
  });
  await render();
  await vi.waitFor(() => expect(rows()).toContain("Status Not subscribed"));
  expect(button("Subscribe")).toBeTruthy();
});

it("re-reads the server's state after a restore", async () => {
  const restored = deferred<{ active: boolean } | null>();
  mocks.restore.mockReturnValue(restored.promise);
  mocks.rpc.mockImplementation(async (method: string) => {
    if (method === "billing/storeSubscription") return null;
    throw new Error(`Unexpected ${method}`);
  });
  await render();
  await vi.waitFor(() => expect(read("billing/storeSubscription")).toHaveLength(1));
  await act(async () => button("Restore purchases").click());
  await act(async () => restored.resolve(null));
  await vi.waitFor(() => expect(read("billing/storeSubscription")).toHaveLength(2));
  expect(mocks.alert).toHaveBeenCalledWith("No subscription to restore");
});
