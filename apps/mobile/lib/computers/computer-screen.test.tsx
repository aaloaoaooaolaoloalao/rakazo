// @vitest-environment jsdom

import type { ComputerStatus } from "@rakazo/contracts";
import type { Deferred } from "@rakazo/core/test-async";
import { deferred } from "@rakazo/core/test-async";
import type { ReactNode } from "react";
import { act, createElement, Fragment, useEffect } from "react";
import type { Root } from "react-dom/client";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Computer from "../../app/computer";

const rpc = vi.hoisted(() => vi.fn());
const textScale = vi.hoisted(() => ({ fontScale: 1 }));
const appState = vi.hoisted(() => ({ listeners: new Set<(state: string) => void>() }));
const foreground = vi.hoisted(() => ({ value: true }));
const screens = vi.hoisted(() => ({
  mounts: 0,
  error: undefined as undefined | (() => void),
  onMessage: undefined as
    | ((event: { nativeEvent: { data: string; url?: string } }) => void)
    | undefined,
  source: "",
  onLoadStart: undefined as ((event?: { nativeEvent: { url: string } }) => void) | undefined,
}));

vi.mock("../layout/side-insets", () => ({ useSideInsets: () => ({}) }));
vi.mock("react-native", () => {
  function MockView(props: {
    children?: ReactNode;
    style?: {
      flexDirection?: string;
      flex?: number;
      alignSelf?: string;
      color?: string;
      height?: number;
      paddingTop?: number;
    };
    keyboardShouldPersistTaps?: string;
  }) {
    return createElement(
      "div",
      {
        "data-color": props.style?.color,
        "data-direction": props.style?.flexDirection,
        "data-flex": props.style?.flex,
        "data-align-self": props.style?.alignSelf,
        "data-height": props.style?.height,
        "data-padding-top": props.style?.paddingTop,
        "data-persist-taps": props.keyboardShouldPersistTaps,
      },
      props.children,
    );
  }

  function MockPressable(props: {
    children?: ReactNode;
    onPress?: () => void;
    accessibilityLabel?: string;
    accessibilityRole?: string;
    accessibilityState?: { busy?: boolean };
    disabled?: boolean;
  }) {
    return createElement(
      "button",
      {
        type: "button",
        role: props.accessibilityRole,
        "aria-label": props.accessibilityLabel,
        "aria-busy": props.accessibilityState?.busy,
        disabled: props.disabled,
        onClick: () => props.onPress?.(),
      },
      props.children,
    );
  }

  function MockModal(props: { children?: ReactNode; visible?: boolean }) {
    return props.visible ? createElement("section", null, props.children) : null;
  }

  return {
    ActivityIndicator: (props: { size?: string }) =>
      createElement("progress", { "data-size": props.size }),
    Alert: { alert: vi.fn() },
    AppState: {
      addEventListener: (_type: string, listener: (state: string) => void) => {
        appState.listeners.add(listener);
        return { remove: () => appState.listeners.delete(listener) };
      },
    },
    Modal: MockModal,
    StyleSheet: { create: <T,>(styles: T) => styles },
    Pressable: MockPressable,
    ScrollView: MockView,
    Text: MockView,
    View: MockView,
    useWindowDimensions: () => ({ width: 393, height: 852, scale: 3, ...textScale }),
  };
});

vi.mock("../platform/app-foreground", () => ({
  useAppForeground: () => foreground.value,
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAvoidingView: ({ children, enabled }: { children: ReactNode; enabled?: boolean }) =>
    createElement("div", { "data-avoids-keyboard": String(enabled ?? true) }, children),
}));
vi.mock("../../components/computers/computer-keyboard-bar", () => ({
  ComputerKeyboardBar: (props: { active: boolean }) =>
    createElement("div", { "data-keyboard-bar": true, "data-active": String(props.active) }),
}));

vi.mock("react-native-webview", () => {
  return {
    WebView: (props: {
      accessibilityElementsHidden?: boolean;
      importantForAccessibility?: string;
      onMessage?: (event: { nativeEvent: { data: string; url?: string } }) => void;
      onError?: () => void;
      source?: { uri: string };
      onLoadStart?: (event?: { nativeEvent: { url: string } }) => void;
    }) => {
      screens.onMessage = props.onMessage;
      screens.error = props.onError;
      screens.source = props.source?.uri ?? "";
      screens.onLoadStart = props.onLoadStart;
      useEffect(() => {
        screens.mounts += 1;
      }, []);
      return createElement("iframe", {
        title: "screen",
        "data-elements-hidden": String(Boolean(props.accessibilityElementsHidden)),
        "data-important": props.importantForAccessibility ?? "auto",
      });
    },
  };
});

vi.mock("react-native-safe-area-context", () => {
  const Passthrough = (props: { children?: ReactNode }) =>
    createElement(Fragment, null, props.children);
  return {
    initialWindowMetrics: null,
    SafeAreaProvider: Passthrough,
    SafeAreaView: Passthrough,
  };
});

const routeParams = vi.hoisted(() => ({ botId: "bot-1" as string | undefined }));
const routerPush = vi.hoisted(() => vi.fn());
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ botId: routeParams.botId, name: "Basil" }),
  useNavigation: () => ({ setOptions: () => undefined }),
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("react-native-gesture-handler", () => {
  const chain: Record<string, () => unknown> = {};
  for (const name of ["enabled", "runOnJS", "onStart", "onUpdate"]) chain[name] = () => chain;
  return {
    Gesture: { Pinch: () => chain },
    GestureDetector: ({ children }: { children: ReactNode }) => children,
    GestureHandlerRootView: ({ children }: { children: ReactNode }) => children,
  };
});
vi.mock("../../components/bots/bot-avatar", () => ({ BotAvatar: () => null }));
vi.mock("../../components/computers/computer-help-sheet", () => ({
  ComputerHelpSheet: () => null,
}));
vi.mock("../../components/settings/settings-group", () => ({
  SettingsGroup: ({ children }: { children: ReactNode }) => children,
  SettingsSwitch: () => null,
}));
vi.mock("../query/screen-query", () => ({ useScreenQuery: () => ({ data: undefined }) }));
vi.mock("../query/query", () => ({
  rpcQuery: (name: string) => ({ queryKey: [name] }),
  useSave: () => ({ pending: false, error: null, run: () => undefined }),
}));
vi.mock("expo-clipboard", () => ({ getStringAsync: vi.fn(), setStringAsync: vi.fn() }));
vi.mock("./computer-updates", () => ({ computerUpdates: { start: vi.fn() } }));
vi.mock("../../components/computers/computer-hub-menu", () => ({ ComputerHubMenu: () => null }));
vi.mock("../../components/computers/computer-trackpad", () => ({ ComputerTrackpad: () => null }));
vi.mock("../../components/computers/computer-session", () => ({
  ComputerSession: (props: {
    screen: ReactNode;
    keyboard: ReactNode;
    releaseActions: ReactNode;
    inControl: boolean;
    keyboardOn: boolean;
    takeControlDisabled: boolean;
    fault: { message: string; onRetry: () => void } | null;
    onClose: () => void;
    onTakeControl: () => void;
    onToggleKeyboard: () => void;
  }) =>
    createElement(
      "div",
      null,
      createElement("button", {
        type: "button",
        "aria-label": "Close computer",
        onClick: props.onClose,
      }),
      props.screen,
      props.releaseActions,
      props.inControl
        ? createElement("button", {
            type: "button",
            "aria-label": "Show keyboard",
            onClick: props.onToggleKeyboard,
          })
        : createElement(
            "button",
            { type: "button", disabled: props.takeControlDisabled, onClick: props.onTakeControl },
            "Take control",
          ),
      props.inControl && props.keyboardOn ? props.keyboard : null,
      props.fault
        ? createElement(
            "div",
            null,
            props.fault.message,
            createElement(
              "button",
              { type: "button", onClick: props.fault.onRetry },
              "Retry screen",
            ),
          )
        : null,
    ),
}));

vi.mock("../../components/native/native-action-button", () => {
  return {
    NativeActionButton: (props: {
      label: string;
      onPress: () => void;
      prominence?: string;
      size?: string;
      disabled?: boolean;
    }) =>
      createElement(
        "button",
        {
          type: "button",
          "data-prominence": props.prominence,
          "data-size": props.size,
          disabled: props.disabled,
          onClick: props.onPress,
        },
        props.label,
      ),
  };
});

vi.mock("../../components/native/glass-icon-button", () => {
  return {
    GlassIconButton: (props: { accessibilityLabel: string; onPress: () => void }) =>
      createElement("button", {
        type: "button",
        "aria-label": props.accessibilityLabel,
        onClick: props.onPress,
      }),
  };
});

const apiBase = vi.hoisted(() => ({ current: "https://api.example.test" }));
vi.mock("../api/api", () => ({ currentApiBase: () => apiBase.current, rpc }));

vi.mock("../native/native", () => ({
  native: { groupedPage: "grouped-page" },
  useMobileTokens: () => ({
    background: "background",
    border: "border",
    card: "card",
    foreground: "foreground",
    muted: "muted",
    mutedForeground: "muted-foreground",
    primary: "primary",
    destructive: "destructive",
    success: "success",
  }),
}));

vi.mock("../native/native-controls", () => ({ iosAtLeast: () => false }));
vi.mock("../appearance/appearance", () => ({
  mobileTokens: () => ({}),
  mobilePalette: () => ({ background: "bg", foreground: "fg", mutedForeground: "mf" }),
}));

const botWorking: ComputerStatus = {
  botId: "bot-1",
  mode: "team",
  kind: "docker",
  state: "running",
  controlHolder: "none",
  controlBotId: null,
  takeoverRequested: false,
  screenAvailable: true,
  screenWidth: 1280,
  screenHeight: 800,
  homeRevision: null,
  busyBotName: "Basil",
  canUpdate: false,
  terminalAvailable: false,
};

function respond(status: ComputerStatus, screenUrl = "https://screen.example.test/embed") {
  rpc.mockImplementation(async (method: string) => {
    if (method === "computer/status") return status;
    if (method === "computer/screenUrl") return { url: screenUrl };
    return {};
  });
}

function calls(method: string) {
  return rpc.mock.calls.filter(([called]) => called === method);
}

describe("computer screen", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  beforeEach(() => {
    rpc.mockReset();
    routeParams.botId = "bot-1";
    textScale.fontScale = 1;
    appState.listeners.clear();
    foreground.value = true;
    screens.mounts = 0;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = undefined;
    container = undefined;
    vi.unstubAllGlobals();
  });

  async function settle() {
    await act(async () => {
      for (let tick = 0; tick < 20; tick += 1) await Promise.resolve();
    });
  }

  async function render() {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(<Computer />);
    });
    await settle();
    return container;
  }

  function preview(view: HTMLElement) {
    const element = view.querySelector<HTMLButtonElement>('[aria-label="Open in full window"]');
    if (!element) throw new Error("missing preview");
    return element;
  }

  function takeControlButtons(view: HTMLElement) {
    return Array.from(view.querySelectorAll("button")).filter(
      (button) => button.textContent === "Take control",
    );
  }

  it("offers Retry screen when the full-window page fails to load", async () => {
    respond(botWorking);
    const view = await render();
    await act(async () => preview(view).click());
    await settle();
    expect(view.querySelector("section iframe")).not.toBeNull();
    expect(screens.error).toBeTypeOf("function");
    act(() => screens.error?.());
    const window = view.querySelector("section");
    expect(window?.textContent).toContain("Could not load the desktop.");
    expect(window?.textContent).toContain("Retry screen");
  });

  it("keeps an unreachable screen's error while later reads rotate its token", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    respond(botWorking);
    const original = rpc.getMockImplementation()!;
    const expiresAt = Date.now() + 60 * 60_000;
    let token = 0;
    rpc.mockImplementation(async (method: string, ...args: unknown[]) => {
      if (method !== "computer/screenUrl") return original(method, ...args);
      token += 1;
      return { url: `http://127.0.0.1:5180/novnc/session/view/${expiresAt}.t${token}/embed.html` };
    });
    const view = await render();
    act(() => screens.error?.());
    expect(view.textContent).toContain("Could not load the desktop.");
    const mounted = screens.mounts;
    const reads = calls("computer/screenUrl").length;
    for (let poll = 0; poll < 5; poll += 1) {
      await act(async () => vi.advanceTimersByTimeAsync(2_000));
      await settle();
    }
    // The failed URL is read again once, and that fresh token alone does not reload the page.
    expect(calls("computer/screenUrl").length).toBe(reads + 1);
    expect(screens.mounts).toBe(mounted);
    expect(view.textContent).toContain("Could not load the desktop.");
    expect(view.textContent).toContain("Retry screen");
    vi.useRealTimers();
  });

  it("shows a fixed screen failure when the page stalls", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    respond(botWorking);
    const original = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (method: string, ...args: unknown[]) =>
      method === "computer/screenUrl"
        ? { url: "https://screen.example.test/novnc/session/view/1.first/vnc.html" }
        : original(method, ...args),
    );
    const view = await render();
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(view.textContent).toContain("Could not connect to the computer screen");
    expect(view.textContent).toContain("Retry screen");
    vi.useRealTimers();
  });

  it("keeps an Android sandboxed screen connected past the state-report deadline", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const screen = "https://screen.example.test/novnc/session/view/1.t/vnc.html";
    respond(botWorking, screen);
    const view = await render();
    await act(async () => {
      screens.onLoadStart?.({ nativeEvent: { url: screen } });
      screens.onMessage?.({
        nativeEvent: { url: "null", data: '{"rakazoScreen":"connected"}' },
      });
    });
    await act(async () => vi.advanceTimersByTimeAsync(16_000));
    expect(view.querySelector("iframe")).not.toBeNull();
    expect(view.textContent).not.toContain("Could not connect to the computer screen");
    expect(view.textContent).not.toContain("Retry screen");
    vi.useRealTimers();
  });

  it("rejects opaque state reports after navigating away from the authorized screen", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    respond(botWorking, "https://screen.example.test/novnc/session/view/1.t/vnc.html");
    const view = await render();
    await act(async () => {
      screens.onLoadStart?.({ nativeEvent: { url: "https://elsewhere.example.test/" } });
      screens.onMessage?.({
        nativeEvent: { url: "null", data: '{"rakazoScreen":"connected"}' },
      });
    });
    await act(async () => vi.advanceTimersByTimeAsync(16_000));
    expect(view.textContent).toContain("Could not connect to the computer screen");
    vi.useRealTimers();
  });

  it("does not rearm a connected retained page on token rotation", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    respond(botWorking);
    const original = rpc.getMockImplementation()!;
    let token = "first";
    rpc.mockImplementation(async (method: string, ...args: unknown[]) =>
      method === "computer/screenUrl"
        ? { url: "https://screen.example.test/novnc/session/view/1." + token + "/vnc.html" }
        : original(method, ...args),
    );
    const view = await render();
    act(() =>
      screens.onMessage?.({
        nativeEvent: { data: JSON.stringify({ rakazoScreen: "connected" }), url: screens.source },
      }),
    );
    token = "second";
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    await settle();
    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(view.textContent).not.toContain("Could not connect to the computer screen");
    expect(view.textContent).not.toContain("Retry screen");
    vi.useRealTimers();
  });

  it("shows a fixed reason for a failed report and retries a healthy screen", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    respond(botWorking);
    const view = await render();
    const report = (data: Record<string, string>) =>
      act(() =>
        screens.onMessage?.({ nativeEvent: { data: JSON.stringify(data), url: screens.source } }),
      );
    expect(view.textContent).not.toContain("Could not connect to the computer screen");
    expect(screens.onMessage).toBeTypeOf("function");
    report({ rakazoScreen: "failed" });
    expect(view.textContent).toContain("Could not connect to the computer screen");
    const mounted = screens.mounts;
    const retry = Array.from(view.querySelectorAll("button")).find(
      (button) => button.textContent === "Retry screen",
    );
    expect(retry).toBeDefined();
    await act(async () => retry?.click());
    await settle();
    expect(screens.mounts).toBeGreaterThan(mounted);
    report({ rakazoScreen: "connected" });
    expect(view.textContent).not.toContain("Could not connect to the computer screen");
    // A drop reconnects by itself. A dying page's further terminal reports are more words for
    // the same drop: they don't spend tries. Only loads that come back without connecting do.
    const load = () => act(() => screens.onLoadStart?.());
    report({ rakazoScreen: "disconnected" });
    expect(view.textContent).not.toContain("The screen connection closed.");
    report({ rakazoScreen: "failed" });
    expect(view.textContent).not.toContain("Could not connect to the computer screen");
    report({ rakazoScreen: "failed" });
    expect(view.textContent).not.toContain("Could not connect to the computer screen");
    for (let reload = 0; reload < 3; reload += 1) {
      await load();
      report({ rakazoScreen: "failed" });
      if (reload < 2) {
        expect(view.textContent).not.toContain("Could not connect to the computer screen");
      }
    }
    expect(view.textContent).toContain("Could not connect to the computer screen");
    // A pressed Retry starts the screen over: its next flash connection still reconnects
    // with the whole budget rather than showing the error at once.
    const retryAgain = Array.from(view.querySelectorAll("button")).find(
      (button) => button.textContent === "Retry screen",
    );
    expect(retryAgain).toBeDefined();
    await act(async () => retryAgain?.click());
    await settle();
    await load();
    report({ rakazoScreen: "connected" });
    report({ rakazoScreen: "disconnected" });
    expect(view.textContent).not.toContain("The screen connection closed.");
    vi.useRealTimers();
  });

  it("gives a switched-to bot a fresh reconnect budget", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const bot2Working = { ...botWorking, botId: "bot-2" };
    rpc.mockImplementation(async (method: string, args?: { botId?: string }) => {
      const status = args?.botId === "bot-2" ? bot2Working : botWorking;
      if (method === "computer/status") return status;
      if (method === "computer/screenUrl") return { url: "https://screen.example.test/embed" };
      return {};
    });
    const view = await render();
    const report = (data: Record<string, string>) =>
      act(() =>
        screens.onMessage?.({ nativeEvent: { data: JSON.stringify(data), url: screens.source } }),
      );
    const load = () => act(() => screens.onLoadStart?.());
    // Exhaust this bot's screen: flash connections and failed reloads reach the error.
    await load();
    await report({ rakazoScreen: "connected" });
    await report({ rakazoScreen: "disconnected" });
    for (let reload = 0; reload < 3; reload += 1) {
      await load();
      await report({ rakazoScreen: "failed" });
    }
    expect(view.textContent).toContain("Could not connect to the computer screen");
    // Another bot's screen starts with its own budget: its first flash connection
    // reconnects instead of inheriting the exhausted one.
    routeParams.botId = "bot-2";
    await act(async () => {
      root?.render(<Computer />);
    });
    await settle();
    await load();
    await report({ rakazoScreen: "connected" });
    await report({ rakazoScreen: "disconnected" });
    expect(view.textContent).not.toContain("The screen connection closed.");
    vi.useRealTimers();
  });

  it("opens the full window from the preview without taking control from the bot", async () => {
    respond(botWorking);
    const view = await render();
    expect(view.querySelector("section")).toBeNull();

    await act(async () => preview(view).click());
    await settle();

    const fullWindow = view.querySelector("section");
    expect(fullWindow?.querySelector('[aria-label="Close computer"]')).not.toBeNull();
    expect(calls("computer/takeover")).toEqual([]);
    expect(view.querySelector("[data-keyboard-bar]")).toBeNull();
    const screens = view.querySelectorAll("iframe");
    expect(screens).toHaveLength(1);
    expect(fullWindow?.contains(screens[0] ?? null)).toBe(true);
    expect(screens[0]?.getAttribute("data-elements-hidden")).toBe("true");
    expect(screens[0]?.getAttribute("data-important")).toBe("no-hide-descendants");
    const headerTakeControl = takeControlButtons(view).find((button) =>
      fullWindow?.contains(button),
    );
    expect(headerTakeControl).toBeDefined();
    respond({ ...botWorking, controlHolder: "user", controlBotId: "bot-1", busyBotName: null });
    await act(async () => headerTakeControl?.click());
    await settle();

    expect(calls("computer/takeover")).toEqual([["computer/takeover", { botId: "bot-1" }]]);
    expect(fullWindow?.querySelector("iframe")?.getAttribute("data-elements-hidden")).toBe("false");
    expect(fullWindow?.querySelector("iframe")?.getAttribute("data-important")).toBe("auto");
    expect(fullWindow?.querySelector('[aria-label="Show keyboard"]')).not.toBeNull();
  });

  it("wakes a sleeping computer from the preview without taking control", async () => {
    respond({ ...botWorking, state: "suspended", busyBotName: null });
    const view = await render();
    expect(calls("computer/boot")).toEqual([]);

    await act(async () => preview(view).click());
    await settle();

    expect(calls("computer/boot")).toHaveLength(1);
    expect(calls("computer/takeover")).toEqual([]);
    expect(view.querySelector("[data-keyboard-bar]")).toBeNull();
  });

  it("takes control only from the Take control button", async () => {
    respond(botWorking);
    const view = await render();

    await act(async () => takeControlButtons(view)[0]?.click());
    await settle();

    expect(calls("computer/takeover")).toEqual([["computer/takeover", { botId: "bot-1" }]]);
  });

  function statusLabel(view: HTMLElement) {
    const label = Array.from(view.querySelectorAll("div")).find(
      (element) => element.textContent === "Basil is using it" && !element.querySelector("div"),
    );
    if (!label) throw new Error("missing status label");
    return label;
  }

  it("names the preview as a button", async () => {
    respond(botWorking);
    const view = await render();

    expect(preview(view).getAttribute("role")).toBe("button");
  });

  it("keeps the view-only screen out of the accessibility tree", async () => {
    respond(botWorking);
    const view = await render();

    const screen = view.querySelector("iframe");
    expect(screen?.getAttribute("data-elements-hidden")).toBe("true");
    expect(screen?.getAttribute("data-important")).toBe("no-hide-descendants");
  });

  async function setForeground(value: boolean) {
    foreground.value = value;
    act(() => root?.render(<Computer />));
    await settle();
  }

  it.each([false, true])(
    "unmounts the screen in the background and mounts fresh on return (full window: %s)",
    async (fullWindow) => {
      respond(botWorking);
      const view = await render();
      if (fullWindow) {
        await act(async () => preview(view).click());
        await settle();
      }
      expect(view.querySelectorAll("iframe")).toHaveLength(1);
      const mounted = screens.mounts;

      await setForeground(false);
      expect(view.querySelector("iframe")).toBeNull();
      expect(screens.mounts).toBe(mounted);

      await setForeground(true);
      expect(view.querySelectorAll("iframe")).toHaveLength(1);
      expect(screens.mounts).toBe(mounted + 1);
      expect(Boolean(view.querySelector("section iframe"))).toBe(fullWindow);
    },
  );

  it("stops heartbeats in the background and resumes them on return", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      respond(botWorking);
      await render();
      expect(calls("computer/heartbeat")).toHaveLength(1);
      await act(async () => vi.advanceTimersByTime(60_000));
      expect(calls("computer/heartbeat")).toHaveLength(2);

      await setForeground(false);
      await act(async () => vi.advanceTimersByTime(120_000));
      expect(calls("computer/heartbeat")).toHaveLength(2);

      await setForeground(true);
      expect(calls("computer/heartbeat")).toHaveLength(3);
      await act(async () => vi.advanceTimersByTime(60_000));
      expect(calls("computer/heartbeat")).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the screen accessible in the full window while the user has control", async () => {
    respond({ ...botWorking, controlHolder: "user", controlBotId: "bot-1", busyBotName: null });
    const view = await render();

    await act(async () => preview(view).click());
    await settle();

    const screens = view.querySelectorAll("iframe");
    expect(screens).toHaveLength(1);
    expect(screens[0]?.getAttribute("data-elements-hidden")).toBe("false");
    expect(screens[0]?.getAttribute("data-important")).toBe("auto");
  });

  it("lets the full window's buttons take a tap while the computer keyboard is up", async () => {
    respond({ ...botWorking, controlHolder: "user", controlBotId: "bot-1", busyBotName: null });
    const view = await render();
    await act(async () => preview(view).click());
    await settle();

    await act(async () =>
      view.querySelector<HTMLButtonElement>('section [aria-label="Show keyboard"]')?.click(),
    );
    const close = view.querySelector('section [aria-label="Close computer"]');
    const scroll = close?.closest("[data-persist-taps]");
    expect(scroll?.getAttribute("data-persist-taps")).toBe("always");
    expect(scroll?.contains(view.querySelector("[data-keyboard-bar]"))).toBe(true);
  });

  function respondTakingControl() {
    let held = false;
    rpc.mockImplementation(async (method: string) => {
      if (method === "computer/takeover") {
        held = true;
        return { leaseId: "lease-1", expiresAt: new Date().toISOString() };
      }
      if (method === "computer/status") {
        return held
          ? {
              ...botWorking,
              controlHolder: "user",
              controlBotId: "bot-1",
              controlLeaseId: "lease-1",
              busyBotName: null,
            }
          : { ...botWorking, busyBotName: null };
      }
      if (method === "computer/screenUrl") return { url: "https://screen.example.test/embed" };
      return {};
    });
  }

  async function takeControl(view: HTMLElement) {
    await act(async () => takeControlButtons(view)[0]?.click());
    await settle();
  }

  it("hands its lease back when the full window closes, and checks in often while holding it", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      respondTakingControl();
      const view = await render();
      await takeControl(view);
      const beats = calls("computer/heartbeat").length;
      await act(async () => vi.advanceTimersByTime(15_000));
      expect(calls("computer/heartbeat").length).toBeGreaterThan(beats);
      expect(calls("computer/release")).toHaveLength(0);

      await act(async () =>
        view.querySelector<HTMLButtonElement>('[aria-label="Close computer"]')?.click(),
      );
      await settle();
      expect(calls("computer/release")).toEqual([
        ["computer/release", { botId: "bot-1", leaseId: "lease-1" }],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("hands its lease back when the computer screen goes away while open", async () => {
    respondTakingControl();
    const view = await render();
    await takeControl(view);
    act(() => root?.unmount());
    root = undefined;
    expect(calls("computer/release")).toEqual([
      ["computer/release", { botId: "bot-1", leaseId: "lease-1" }],
    ]);
  });

  it("loads the screen again when the app returns from the background", async () => {
    respond({ ...botWorking, controlHolder: "user", controlBotId: "bot-1", busyBotName: null });
    const view = await render();
    await act(async () => preview(view).click());
    await settle();
    const opened = screens.mounts;

    const emit = async (state: string) => {
      await act(async () => {
        for (const listener of appState.listeners) listener(state);
      });
      await settle();
    };
    await emit("inactive");
    await emit("active");
    expect(screens.mounts).toBe(opened);

    await emit("background");
    await emit("active");
    expect(screens.mounts).toBe(opened + 1);
    expect(view.querySelector("section iframe")?.getAttribute("data-elements-hidden")).toBe(
      "false",
    );
  });
  describe("when a connected screen drops", () => {
    // A screen through the web server's proxy, which answers the status-only probe.
    async function openScreen(
      screenUrl = "https://api.example.test/novnc/session/control/1.t/vnc.html",
    ) {
      respond(
        { ...botWorking, controlHolder: "user", controlBotId: "bot-1", busyBotName: null },
        screenUrl,
      );
      const view = await render();
      await act(async () => preview(view).click());
      await settle();
      return view;
    }
    async function post(data: string, url = screens.source) {
      await act(async () => screens.onMessage?.({ nativeEvent: { data, url } }));
      await settle();
    }
    async function load() {
      await act(async () => screens.onLoadStart?.());
    }
    const wait = (ms: number) =>
      act(async () => {
        await new Promise((resolve) => setTimeout(resolve, ms));
      });

    it("loads the screen again by itself, a second after the drop", async () => {
      const fetchStub = vi.fn(async () => ({ status: 200 }) as Response);
      vi.stubGlobal("fetch", fetchStub);
      await openScreen();
      await load();
      await post('{"rakazoScreen":"connected"}');
      const opened = screens.mounts;
      await post('{"rakazoScreen":"disconnected"}');
      expect(screens.mounts).toBe(opened);
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened + 1);
      expect(fetchStub).toHaveBeenCalledTimes(1);
      // It asks the server's status-only probe, never the computer's page itself.
      expect(String((fetchStub.mock.calls[0] as unknown[])[0])).toContain("rakazo_probe=1");

      // A second drop of a connection that only flashed up reconnects too, waiting twice
      // as long this time.
      await load();
      await post('{"rakazoScreen":"connected"}');
      await post('{"rakazoScreen":"disconnected"}');
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened + 1);
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened + 2);
    });

    it("keeps one reconnect while its reload is still on its way", async () => {
      const fetchStub = vi.fn(async () => ({ status: 200 }) as Response);
      vi.stubGlobal("fetch", fetchStub);
      await openScreen();
      await load();
      await post('{"rakazoScreen":"connected"}');
      const opened = screens.mounts;
      // The reconnect's refresh answers slowly; the dying page reports the same drop again
      // while that one reload is still loading.
      const original = rpc.getMockImplementation()!;
      let hangNext: ((resolve: () => void) => void) | undefined;
      let release: (() => void) | undefined;
      rpc.mockImplementation(async (method: string, ...args: unknown[]) => {
        if (method === "computer/screenUrl" && hangNext) {
          const hang = hangNext;
          hangNext = undefined;
          await new Promise<void>((resolve) => hang(resolve));
        }
        return original(method, ...args);
      });
      hangNext = (resolve) => {
        release = resolve;
      };
      await post('{"rakazoScreen":"disconnected"}');
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened);
      await post('{"rakazoScreen":"failed"}');
      await act(async () => release?.());
      await settle();
      expect(screens.mounts).toBe(opened + 1);
      // The repeated report must not have started a second reload.
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened + 1);
    });

    it("waits for a screen the API can't check yet before loading it again", async () => {
      const statuses = [503, 503, 200];
      const fetchStub = vi.fn(async () => ({ status: statuses.shift() ?? 200 }) as Response);
      vi.stubGlobal("fetch", fetchStub);
      await openScreen();
      await load();
      await post('{"rakazoScreen":"connected"}');
      const opened = screens.mounts;
      await post('{"rakazoScreen":"disconnected"}');
      await wait(2200);
      await settle();
      // Still waiting: two unavailable answers, no reload yet.
      expect(screens.mounts).toBe(opened);
      await wait(1100);
      await settle();
      expect(fetchStub).toHaveBeenCalledTimes(3);
      expect(screens.mounts).toBe(opened + 1);
    });

    it("stops waiting when the screen is closed", async () => {
      const fetchStub = vi.fn(async () => ({ status: 503 }) as Response);
      vi.stubGlobal("fetch", fetchStub);
      const view = await openScreen();
      await load();
      await post('{"rakazoScreen":"connected"}');
      await post('{"rakazoScreen":"disconnected"}');
      await wait(1100);
      await settle();
      const asked = fetchStub.mock.calls.length;
      await act(async () =>
        view.querySelector<HTMLButtonElement>('[aria-label="Close computer"]')?.click(),
      );
      await settle();
      await wait(2200);
      expect(fetchStub.mock.calls.length).toBeLessThanOrEqual(asked + 1);
    });

    it("probes a screen the web server serves on another port than the API", async () => {
      // The default setup: the app talks to the API on :3100, and screens are sealed for the
      // web server on :5173.
      apiBase.current = "http://192.168.1.10:3100";
      try {
        const fetchStub = vi.fn(async () => ({ status: 204 }) as Response);
        vi.stubGlobal("fetch", fetchStub);
        await openScreen("http://192.168.1.10:5173/novnc/session/control/1.t/vnc.html");
        await load();
        await post('{"rakazoScreen":"connected"}');
        const opened = screens.mounts;
        await post('{"rakazoScreen":"disconnected"}');
        await wait(1100);
        await settle();
        expect(String((fetchStub.mock.calls[0] as unknown[])[0])).toBe(
          "http://192.168.1.10:5173/novnc/session/control/1.t/vnc.html?rakazo_probe=1",
        );
        expect(screens.mounts).toBe(opened + 1);
      } finally {
        apiBase.current = "https://api.example.test";
      }
    });

    it("loads a screen outside the proxy again without probing it", async () => {
      const fetchStub = vi.fn(async () => ({ status: 200 }) as Response);
      vi.stubGlobal("fetch", fetchStub);
      await openScreen("https://screen.example.test/embed");
      await load();
      await post('{"rakazoScreen":"connected"}');
      const opened = screens.mounts;
      await post('{"rakazoScreen":"disconnected"}');
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened + 1);
      expect(fetchStub).not.toHaveBeenCalled();
    });

    it("only hears states from the screen's own page", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({ status: 200 }) as Response),
      );
      await openScreen();
      await load();
      const opened = screens.mounts;
      await post('{"rakazoScreen":"connected"}', "https://elsewhere.example.test/page");
      await post('{"rakazoScreen":"disconnected"}', "https://elsewhere.example.test/page");
      await post('{"rakazoScreen":"connected"}', undefined as unknown as string);
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened);
    });

    it("doesn't reload a screen that never connected or posted something else", async () => {
      await openScreen();
      await load();
      const opened = screens.mounts;
      await post('{"rakazoScreen":"disconnected"}');
      await post('{"rakazoScreen":"connected","detail":"x"}');
      await post('{"rakazoScreen":"disconnected"}');
      await post('{"rakazoScreen":"reconnect"}');
      await post("not json");
      await wait(1100);
      await settle();
      expect(screens.mounts).toBe(opened);
    });
  });

  describe("while the computer boots", () => {
    const stopped: ComputerStatus = { ...botWorking, state: "stopped", busyBotName: null };
    const idle: ComputerStatus = { ...botWorking, busyBotName: null };
    let status: ComputerStatus;
    let boots: { resolve: () => void; reject: (error: Error) => void }[];

    beforeEach(() => {
      boots = [];
      status = stopped;
      rpc.mockImplementation(async (method: string) => {
        if (method === "computer/status") return status;
        if (method === "computer/screenUrl")
          return { url: status.state === "running" ? "https://screen.example.test/embed" : null };
        if (method === "computer/boot")
          return new Promise<void>((resolve, reject) => boots.push({ resolve, reject }));
        return {};
      });
    });

    function previewButton(view: HTMLElement) {
      const element = view.querySelector<HTMLButtonElement>('button[role="button"]');
      if (!element) throw new Error("missing preview");
      return element;
    }

    function tryAgain(view: HTMLElement) {
      return Array.from(view.querySelectorAll("button")).find(
        (button) => button.textContent === "Try again",
      );
    }

    async function finishBoot(next: ComputerStatus) {
      status = next;
      await act(async () => boots.at(-1)?.resolve());
      await settle();
    }

    it("shows the boot in the preview, without covering Back, and blocks a second start", async () => {
      const view = await render();

      expect(calls("computer/boot")).toHaveLength(1);
      expect(view.querySelector("section")).toBeNull();
      expect(view.querySelector("progress")).not.toBeNull();
      expect(view.textContent).toContain("Booting live desktop…");
      expect(previewButton(view).disabled).toBe(true);
      expect(previewButton(view).getAttribute("aria-label")).toBe("Booting live desktop…");
      expect(previewButton(view).getAttribute("aria-busy")).toBe("true");
      expect(takeControlButtons(view)[0]?.disabled).toBe(true);

      await finishBoot(idle);

      expect(view.querySelector("section")).toBeNull();
      expect(view.querySelector("progress")).toBeNull();
      expect(view.querySelector("iframe")).not.toBeNull();
      expect(preview(view).disabled).toBe(false);
      expect(takeControlButtons(view)[0]?.disabled).toBe(false);
    });

    it("opens the full window once a tapped boot finishes", async () => {
      status = { ...stopped, state: "suspended" };
      const view = await render();
      expect(calls("computer/boot")).toEqual([]);

      await act(async () => preview(view).click());
      await settle();
      expect(view.querySelector("section")).toBeNull();
      expect(view.querySelector("progress")).not.toBeNull();

      await finishBoot(idle);

      expect(view.querySelector("section")).not.toBeNull();
      expect(calls("computer/takeover")).toEqual([]);
    });

    it("leaves the boot to finish on the server when the screen closes", async () => {
      await render();
      expect(calls("computer/boot")).toHaveLength(1);
      act(() => root?.unmount());
      root = undefined;
      const callsBefore = rpc.mock.calls.length;

      status = idle;
      await act(async () => boots[0]?.resolve());
      await settle();

      expect(rpc.mock.calls.length).toBe(callsBefore);
    });

    it.each([
      new Error("Internal server error"),
      Object.assign(new Error("Service failed"), { status: 500 }),
      new Error("HTTP 503 Service unavailable"),
      new Error("Network request failed"),
      new Error("Request timed out"),
    ])("shows friendly recovery for %s", async (error) => {
      const view = await render();
      await act(async () => boots[0]?.reject(error));
      await settle();

      expect(view.textContent).toContain(
        "Something went wrong while it was starting. Try again in a moment.",
      );
      expect(view.textContent).not.toContain(error.message);
      expect(tryAgain(view)?.getAttribute("data-prominence")).toBe("primary");
      expect(tryAgain(view)?.disabled).toBe(false);
    });

    it.each([
      new Error("Network request failed"),
      Object.assign(new Error("Service failed"), { status: 500 }),
    ])("explains retry after a running computer's reconnect fails: %s", async (error) => {
      status = idle;
      const view = await render();
      expect(calls("computer/boot")).toHaveLength(1);
      await act(async () => boots[0]?.reject(error));
      await settle();

      expect(view.textContent).not.toContain("Couldn't start the computer");
      expect(view.textContent).toContain(
        "Something went wrong while it was starting. Try again in a moment.",
      );
      expect(tryAgain(view)?.disabled).toBe(false);
    });

    it("offers Try again after a failed boot", async () => {
      const view = await render();
      expect(tryAgain(view)).toBeUndefined();

      await act(async () => boots[0]?.reject(new Error("Computer is busy")));
      await settle();

      expect(view.textContent).toContain("Computer is busy");
      expect(view.querySelector("progress")).toBeNull();
      expect(preview(view).disabled).toBe(false);
      expect(tryAgain(view)).toBeDefined();

      await act(async () => tryAgain(view)?.click());
      await settle();
      expect(calls("computer/boot")).toHaveLength(2);
      expect(tryAgain(view)).toBeUndefined();
      expect(view.textContent).not.toContain("Computer is busy");
      expect(view.querySelector("progress")).not.toBeNull();

      await finishBoot(idle);
      expect(view.textContent).not.toContain("Computer is busy");
      expect(view.querySelector("iframe")).not.toBeNull();
    });

    it("names the bot using the computer when a boot is refused as busy", async () => {
      const view = await render();
      status = { ...status, busyBotName: "Atlas" };
      await act(async () =>
        boots[0]?.reject(Object.assign(new Error("Computer is busy"), { code: "COMPUTER_BUSY" })),
      );
      await settle();

      expect(view.textContent).toContain("Atlas is using it");
      expect(view.textContent).not.toContain("Couldn't start the computer");
      expect(view.textContent).not.toContain("Computer is busy");
      expect(tryAgain(view)).toBeUndefined();
    });

    it("keeps a failed boot's error and Try again through later status checks", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const view = await render();
        await act(async () => boots[0]?.reject(new Error("Computer is busy")));
        await settle();

        // The next poll reads a stopped computer with no screen and no error of its own.
        await act(async () => vi.advanceTimersByTime(2000));
        await settle();
        expect(calls("computer/screenUrl").length).toBeGreaterThan(0);
        expect(view.textContent).toContain("Computer is busy");
        expect(tryAgain(view)).toBeDefined();

        status = { ...stopped, state: "error" };
        await act(async () => vi.advanceTimersByTime(2000));
        await settle();
        expect(view.textContent).toContain("Computer failed to boot");
        expect(tryAgain(view)).toBeDefined();
      } finally {
        vi.useRealTimers();
      }
    });

    it("drops Try again once a later status shows the computer running", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const view = await render();
        await act(async () => boots[0]?.reject(new Error("Computer is busy")));
        await settle();
        expect(tryAgain(view)).toBeDefined();

        // Another client started it.
        status = idle;
        await act(async () => vi.advanceTimersByTime(2000));
        await settle();
        expect(view.querySelector("iframe")).not.toBeNull();
        expect(tryAgain(view)).toBeUndefined();
        expect(calls("computer/boot")).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("reports a takeover that times out on a running computer", async () => {
      status = idle;
      const base = rpc.getMockImplementation()!;
      rpc.mockImplementation((method: string, ...rest: unknown[]) =>
        method === "computer/takeover"
          ? Promise.reject(
              Object.defineProperty(new Error("Request timed out"), "name", {
                value: "TimeoutError",
              }),
            )
          : base(method, ...rest),
      );
      const view = await render();
      await act(async () => boots[0]?.resolve());
      await settle();
      expect(view.querySelector("iframe")).not.toBeNull();
      const bootsBefore = calls("computer/boot").length;

      await act(async () => takeControlButtons(view)[0]?.click());
      await settle();

      expect(calls("computer/takeover")).toHaveLength(1);
      expect(calls("computer/boot")).toHaveLength(bootsBefore);
      expect(view.textContent).toContain("Request timed out");
      expect(view.textContent).not.toContain("Couldn't start the computer");
      expect(tryAgain(view)).toBeUndefined();
      expect(view.querySelector("section")).toBeNull();
    });

    it("keeps and later hands back a Take control the server granted after timing out", async () => {
      status = idle;
      const base = rpc.getMockImplementation()!;
      rpc.mockImplementation((method: string, ...rest: unknown[]) => {
        if (method !== "computer/takeover") return base(method, ...rest);
        // The server granted control after the app stopped waiting for the answer.
        status = {
          ...idle,
          controlHolder: "user",
          controlBotId: "bot-1",
          controlLeaseId: "lease-1",
        };
        return Promise.reject(
          Object.defineProperty(new Error("Request timed out"), "name", {
            value: "TimeoutError",
          }),
        );
      });
      const view = await render();
      await act(async () => boots[0]?.resolve());
      await settle();

      await act(async () => takeControlButtons(view)[0]?.click());
      await settle();
      expect(view.textContent).not.toContain("Request timed out");
      expect(view.querySelector("section")).not.toBeNull();

      await act(async () =>
        view.querySelector<HTMLButtonElement>('[aria-label="Close computer"]')?.click(),
      );
      await settle();
      expect(calls("computer/release")).toContainEqual([
        "computer/release",
        { botId: "bot-1", leaseId: "lease-1" },
      ]);
    });

    it("keeps following the boot after the request times out", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        const view = await render();
        const timeout = Object.defineProperty(new Error("Request timed out"), "name", {
          value: "TimeoutError",
        });
        status = { ...stopped, state: "booting" };
        await act(async () => boots[0]?.reject(timeout));
        await settle();

        expect(view.textContent).not.toContain("Request timed out");
        expect(view.textContent).not.toContain("Could not reach the server");
        expect(tryAgain(view)).toBeUndefined();

        await act(async () => vi.advanceTimersByTime(2000));
        await settle();
        expect(view.querySelector("progress")).not.toBeNull();
        expect(view.textContent).toContain("Booting live desktop…");

        status = idle;
        await act(async () => vi.advanceTimersByTime(2000));
        await settle();
        expect(view.querySelector("progress")).toBeNull();
        expect(view.querySelector("iframe")).not.toBeNull();
        expect(calls("computer/boot")).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
