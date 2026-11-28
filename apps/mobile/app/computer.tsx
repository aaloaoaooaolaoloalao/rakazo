import { useLingui } from "@lingui/react/macro";
import { useTimeout } from "@rakazo/chat-ui/hooks";
import type { ComputerReleaseReason } from "@rakazo/contracts";
import type { ScreenPageState } from "@rakazo/core";
import {
  COMPUTER_CONTROL_HEARTBEAT_MS,
  COMPUTER_HEARTBEAT_MS,
  createScreenReconnect,
  displayName,
  isRetryableError,
  screenProbeUrl,
  waitForScreenPage,
} from "@rakazo/core";
import { computerPreviewPlaceholder } from "@rakazo/i18n/computer-preview";
import { computerLabel } from "@rakazo/i18n/computer-usage";
import { botColors } from "@rakazo/ui-tokens";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import type { RefObject } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { BotAvatar } from "../components/bots/bot-avatar";
import { ComputerHelpSheet } from "../components/computers/computer-help-sheet";
import { ComputerHubMenu } from "../components/computers/computer-hub-menu";
import { ComputerKeyboardBar } from "../components/computers/computer-keyboard-bar";
import type { ComputerSessionMenuAction } from "../components/computers/computer-session";
import { ComputerSession } from "../components/computers/computer-session";
import { ComputerTrackpad } from "../components/computers/computer-trackpad";
import { NativeActionButton } from "../components/native/native-action-button";
import { SettingsGroup, SettingsSwitch } from "../components/settings/settings-group";
import { currentApiBase, rpc } from "../lib/api/api";
import { errorText } from "../lib/api/user-error";
import { mobilePalette } from "../lib/appearance/appearance";
import {
  COMPUTER_LIFECYCLE_TIMEOUT_MS,
  controlLabel,
  embeddableScreenUrl,
  fromScreenPage,
  isProxiedScreenPage,
  nextLoadedScreenUrl,
  retainScreenSource,
  screenPageState,
  screenPageStatus,
  screenStreamKey,
} from "../lib/computers/computer";
import type { ComputerKeyboardCommand } from "../lib/computers/computer-keyboard";
import {
  computerKeyboardReadyProbe,
  computerKeyboardScript,
  createComputerKeyboardBridge,
  isComputerKeyboardReadyMessage,
  NATIVE_COMPUTER_KEYBOARD_BOOT,
} from "../lib/computers/computer-keyboard";
import {
  CLIPBOARD_BRIDGE_SCRIPT,
  COMPUTER_BOT_TOOLS,
  computerPageMessage,
  DESKTOP_ZOOM,
  desktopZoomScript,
  FIT_DESKTOP_SCRIPT,
  POINTER_GESTURES_SCRIPT,
  PULL_CLIPBOARD_SCRIPT,
  pasteTextScript,
  TRACKPAD_INSTALL_SCRIPT,
  trackpadScripts,
} from "../lib/computers/computer-page-scripts";
import { computerUpdates } from "../lib/computers/computer-updates";
import { useComputerBoot } from "../lib/computers/use-computer-boot";
import { useSideInsets } from "../lib/layout/side-insets";
import { native, useMobileTokens } from "../lib/native/native";
import { useScreenHeader } from "../lib/navigation/screen-header";
import { useAppForeground } from "../lib/platform/app-foreground";
import { rpcQuery, useSave } from "../lib/query/query";
import { useScreenQuery } from "../lib/query/screen-query";

function isComputerTool(tool: string) {
  return (COMPUTER_BOT_TOOLS as readonly string[]).includes(tool);
}

/** The computer's screen is dark in every appearance, like the desktop it shows. */
const SCREEN = mobilePalette("dark");

export default function Computer() {
  const sideInsets = useSideInsets();
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const { botId, name: nameParam } = useLocalSearchParams<{ botId?: string; name?: string }>();
  const name = displayName(nameParam, t`Bot`);
  const foreground = useAppForeground();
  const {
    computer,
    setComputer,
    screenUrl,
    setScreenUrl,
    error,
    setError,
    readyBotId,
    setReadyBotId,
    booting,
    setBootingCount,
    bootFailed,
    setBootFailed,
    refreshController,
    bootComputer,
  } = useComputerBoot(botId);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [screenOriginError, setScreenOriginError] = useState(false);
  const [switchingCount, setSwitchingCount] = useState(0);
  const switching = switchingCount > 0;
  const [computerOpen, setComputerOpen] = useState(false);
  const [trackpadOn, setTrackpadOn] = useState(true);
  const [keyboardOn, setKeyboardOn] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // The desktop's pinch zoom, and where the pinch under way started from.
  const zoom = useRef({ scale: 1, start: 1 });

  const botRead = rpcQuery("bots/get", { botId: botId ?? "" });
  const bot = useScreenQuery(botRead, { enabled: Boolean(botId) }).data;
  const access = useSave({
    save: async (allow: boolean, send) => {
      if (!bot) return;
      const others = bot.disabledBuiltinTools.filter((tool) => !isComputerTool(tool));
      await send("bots/update", {
        botId: bot.id,
        disabledBuiltinTools: allow ? others : [...others, ...COMPUTER_BOT_TOOLS],
      });
    },
    stale: [botRead.queryKey],
  });
  const botsMayUse = access.pending
    ? Boolean(access.input)
    : !bot?.disabledBuiltinTools.some(isComputerTool);
  // The keyboard closes on the Hand back tap, not when the server answers.
  const [releasing, setReleasing] = useState(false);
  const autoBooted = useRef<string | null>(null);
  const screenWebViewRef = useRef<WebView<object>>(null);
  const keyboardGate = useRef({
    key: "",
    session: 0,
    bridge: createComputerKeyboardBridge(),
  });
  const heldScreenUrl = useRef<string | null>(null);
  // Bumped to load the screen page again after the app returns from the background or the
  // WebView loses its renderer; either can leave the stream black until it reconnects.
  const [screenReload, setScreenReload] = useState(0);

  const embeddedScreenUrl = embeddableScreenUrl(screenUrl, currentApiBase());
  // Every screen URL read rotates its token, so only a different stream earns a fresh load.
  // Clearing on a rotated token reloaded a screen this device cannot reach every few seconds,
  // and each reload blanked the preview in place of the error.
  const embeddedScreenStream = embeddedScreenUrl ? screenStreamKey(embeddedScreenUrl) : null;
  useEffect(() => setScreenError(null), [embeddedScreenStream]);
  // Without a WebView a dropped URL never fails on its own, so say so instead of a dead preview.
  const unreachableScreen =
    computer?.state === "running" && Boolean(screenUrl) && !embeddedScreenUrl;

  const hasControl =
    computer?.controlHolder === "user" &&
    computer.controlBotId === botId &&
    !computer.controlledByOther;
  const inControl = hasControl && computerOpen;
  const screenVisible =
    computerOpen && computer?.state === "running" && Boolean(embeddedScreenUrl) && !screenError;
  const loadedScreenUrl = nextLoadedScreenUrl(
    heldScreenUrl.current,
    embeddedScreenUrl,
    screenVisible,
  );
  heldScreenUrl.current = loadedScreenUrl;
  // The gate follows the page the WebView actually loaded. A capability refresh that
  // does not reload that page must not open a session the bridge will never acknowledge.
  const keyboardSurfaceKey = `${computerOpen}:${hasControl}:${screenReload}:${loadedScreenUrl ?? ""}`;
  if (keyboardGate.current.key !== keyboardSurfaceKey) {
    keyboardGate.current = {
      key: keyboardSurfaceKey,
      session: keyboardGate.current.session + 1,
      bridge: createComputerKeyboardBridge(),
    };
  }
  const keyboardSession = String(keyboardGate.current.session);

  useEffect(() => {
    if (!computerOpen || !hasControl || !loadedScreenUrl) return;
    const gate = keyboardGate.current;
    if (gate.bridge.isReady()) return;
    const webView = screenWebViewRef.current;
    if (!webView) return;
    webView.injectJavaScript(computerKeyboardReadyProbe(String(gate.session)));
  }, [computerOpen, hasControl, loadedScreenUrl, embeddedScreenUrl, keyboardSession]);

  function injectKeyboardCommands(commands: ComputerKeyboardCommand[]) {
    const webView = screenWebViewRef.current;
    if (!webView) return;
    for (const command of commands) webView.injectJavaScript(computerKeyboardScript(command));
  }

  /** Runs a script on the full-screen page, only while this person holds control of it. */
  function injectPage(script: string) {
    if (inControl) screenWebViewRef.current?.injectJavaScript(script);
  }

  const label = computerLabel(computer?.mode, name);
  const running = computer?.state === "running";

  useScreenHeader({
    title: label,
    action: {
      kind: "menu",
      label: t`More options`,
      symbol: "ellipsis",
      items: [
        ...(running ? [{ id: "stop", label: t`Stop computer` }] : []),
        ...(computer?.canUpdate ? [{ id: "update", label: t`Update computer` }] : []),
        { id: "reset", label: t`Reset computer` },
      ],
      onSelect: (id) => maintain(id as "stop" | "update" | "reset"),
      Fallback: ComputerHubMenu,
    },
  });

  const refresh = refreshController.refresh;

  useEffect(() => {
    setComputer(null);
    setScreenUrl(null);
    setScreenError(null);
    setScreenOriginError(false);
    setError(null);
    setReadyBotId(null);
    setBootingCount(0);
    setBootFailed(false);
    setSwitchingCount(0);
    setComputerOpen(false);
    autoBooted.current = null;
    if (botId) refreshController.start();
    return () => refreshController.dispose();
  }, [botId, refreshController]);

  // The computer status poll and the live WebView are expensive; neither should
  // run while the app is in the background.
  useEffect(() => {
    if (!botId) return;
    if (foreground) refreshController.resume();
    else refreshController.pause();
  }, [botId, foreground, refreshController]);

  useEffect(() => {
    if (!botId || readyBotId !== botId || switching) return;
    if (computer?.state === "booting" || computer?.state === "suspended") return;
    if (autoBooted.current === botId) return;
    autoBooted.current = botId;
    void bootComputer({
      takeControl: false,
      showProgress: computer?.state !== "running",
      force: true,
    }).catch(() => undefined);
  }, [readyBotId, botId, computer?.state, switching]);

  const reloadScreen = useCallback(async () => {
    await refresh().catch(() => undefined);
    heldScreenUrl.current = null;
    setScreenError(null);
    setScreenReload((count) => count + 1);
  }, [refresh]);

  // A screen that drops after connecting loads again by itself now and then; the load goes
  // through the screen's full authorization, so a revoked one stays closed.
  // One reconnect at a time: once its reload is on its way, the same drop's further reports
  // must not start another.
  const screenReconnecting = useRef(false);
  // Each bot's screen has its own reconnect budget, so a committed switch of bots starts a
  // fresh one. useMemo ties the new budget to a committed render: a render that never
  // commits, such as a suspended transition toward another bot that is then cancelled,
  // leaves the screen on screen with its budget.
  const screenReconnect = useMemo(() => createScreenReconnect(), [botId]);
  const screenReconnectTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const screenReconnectWait = useRef<AbortController | null>(null);
  const currentScreenUrl = useRef<string | null>(null);
  currentScreenUrl.current = loadedScreenUrl ?? embeddedScreenUrl;
  const onScreenState = useCallback(
    (state: ScreenPageState) => {
      const next = screenReconnect.report(state);
      if (next !== "reconnect") {
        // A drop that won't reconnect by itself shows why, with Retry.
        const failed = next === "error";
        setScreenOriginError(failed);
        setScreenError(
          !failed
            ? null
            : state === "failed"
              ? t`Could not connect to the computer screen`
              : t`The screen connection closed.`,
        );
        return;
      }
      // One reconnect at a time: while its reload is still on its way, further reports of the
      // same drop only describe it again and must not start a second reload.
      if (screenReconnecting.current) return;
      screenReconnecting.current = true;
      clearTimeout(screenReconnectTimer.current);
      screenReconnectWait.current?.abort();
      const wait = new AbortController();
      screenReconnectWait.current = wait;
      const url = currentScreenUrl.current;
      const delay = screenReconnect.delayMs();
      screenReconnectTimer.current = setTimeout(() => {
        // Wait out an API that can't be reached, so the one reconnect isn't spent on it; the
        // reload then shows whatever the page answers.
        // Only the proxy answers probes; another screen is loaded again straight away.
        const probe = url && isProxiedScreenPage(url) ? screenProbeUrl(url) : null;
        void waitForScreenPage(
          async (signal) => (probe ? screenPageStatus(probe, fetch, signal) : 200),
          { signal: wait.signal },
        ).then((outcome) => {
          if (outcome === "cancelled") {
            screenReconnecting.current = false;
            return;
          }
          void reloadScreen();
        });
      }, delay);
    },
    [reloadScreen, screenReconnect, t],
  );
  const onScreenLoadStart = useCallback(() => {
    screenReconnecting.current = false;
    screenReconnect.loaded();
  }, [screenReconnect]);
  // Closing the screen, leaving the app, switching bots or a new screen URL (taking or
  // releasing control) cancels a pending reconnect.
  useEffect(
    () => () => {
      screenReconnectWait.current?.abort();
      clearTimeout(screenReconnectTimer.current);
      screenReconnecting.current = false;
    },
    // A renewed link for the same screen keeps the page and the pending reconnect.
    [
      botId,
      computerOpen,
      foreground,
      embeddedScreenUrl ? screenStreamKey(embeddedScreenUrl) : null,
    ],
  );

  useEffect(() => {
    if (!computerOpen) return;
    let backgrounded = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") backgrounded = true;
      if (state !== "active" || !backgrounded) return;
      backgrounded = false;
      void reloadScreen();
    });
    return () => subscription.remove();
  }, [computerOpen, reloadScreen]);

  useEffect(() => {
    if (!botId || !foreground || computer?.state !== "running") return;
    // A refused heartbeat (403, 404, 426...) stops until the computer's state changes.
    const ping = () =>
      void rpc("computer/heartbeat", { botId }).catch((error: unknown) => {
        if (!isRetryableError(error)) clearInterval(timer);
      });
    // Control lasts only while the app checks in, so the person holding it checks in often.
    const timer = setInterval(
      ping,
      hasControl ? COMPUTER_CONTROL_HEARTBEAT_MS : COMPUTER_HEARTBEAT_MS,
    );
    ping();
    return () => clearInterval(timer);
  }, [botId, computer?.state, foreground, hasControl]);

  // Control ends with the screen: closing it, switching bots, or leaving hands it back. The
  // server tells the holder their lease, and the hand back names it, so a late one from an old
  // screen never ends newer control.
  const heldBotId = hasControl && computerOpen ? botId : undefined;
  const heldLeaseId = heldBotId ? computer?.controlLeaseId : undefined;
  useEffect(() => {
    if (!heldBotId || !heldLeaseId) return;
    return () => {
      void rpc("computer/release", { botId: heldBotId, leaseId: heldLeaseId }).catch(
        () => undefined,
      );
    };
  }, [heldBotId, heldLeaseId]);

  /** Open the full window. Only an explicit Take control asks for the lease. */
  async function openComputer({ takeControl }: { takeControl: boolean }) {
    if (!botId) return;
    const needsTakeover = takeControl && !hasControl;
    try {
      const opened = await bootComputer({
        takeControl: needsTakeover,
        showProgress: needsTakeover || computer?.state !== "running",
        force: computer?.state !== "running",
      });
      if (!opened || !refreshController.isActive()) return;
      setComputerOpen(true);
      setScreenError(null);
    } catch {
      // error already set
    }
  }

  /** Stop, update or reset the computer, after a confirmation for the two that lose work. */
  function maintain(action: "stop" | "update" | "reset") {
    if (!botId) return;
    const run = async () => {
      try {
        if (action === "update") await computerUpdates.start(botId, "update");
        else await rpc(`computer/${action}`, { botId });
        setComputerOpen(false);
        await refresh();
      } catch (err) {
        Alert.alert(t`Could not update computer`, errorText(err));
      }
    };
    if (action === "update") {
      void run();
      return;
    }
    const stop = action === "stop";
    Alert.alert(
      stop ? t`Stop the computer?` : t`Reset the computer?`,
      stop
        ? t`The computer shuts down, and the bot can't use it until it starts again.`
        : t`Reset erases what's stored on the bot's computer and starts fresh. This can't be undone.`,
      [
        { text: t`Cancel`, style: "cancel" },
        {
          text: stop ? t`Stop computer` : t`Reset computer`,
          style: "destructive",
          onPress: () => void run(),
        },
      ],
    );
  }

  async function pasteFromPhone() {
    const text = await Clipboard.getStringAsync();
    if (!text) {
      Alert.alert(t`Clipboard`, t`Nothing to paste. Copy text on the phone first.`);
      return;
    }
    injectPage(pasteTextScript(text));
  }

  function copyToPhone() {
    injectKeyboardCommands(
      keyboardGate.current.bridge.push({ type: "char", text: "c", control: true }),
    );
    injectPage(PULL_CLIPBOARD_SCRIPT);
  }

  function onSessionMenu(action: ComputerSessionMenuAction) {
    if (action === "paste") void pasteFromPhone();
    else if (action === "copy") copyToPhone();
    else if (action === "resetView") {
      zoom.current = { scale: 1, start: 1 };
      injectPage(desktopZoomScript(1));
      injectPage(FIT_DESKTOP_SCRIPT);
      injectPage(trackpadScripts.recenter());
    } else if (action === "recenter") injectPage(trackpadScripts.recenter());
    else if (action === "reloadScreen") void reloadScreen();
    else maintain(action);
  }

  async function releaseComputer(reason?: ComputerReleaseReason) {
    if (!botId || !refreshController.isActive()) return;
    const action = refreshController.beginAction();
    setReleasing(true);
    try {
      // Hand back and I'm done end whatever control this person holds on the bot's screen.
      await rpc("computer/release", { botId, reason });
      if (!action.isActive()) return;
      setComputerOpen(false);
      await action.refresh().catch(() => undefined);
    } catch {
      if (action.isActive()) {
        setScreenOriginError(false);
        setScreenError(t`Could not continue`);
      }
    } finally {
      setReleasing(false);
      action.finish();
    }
  }

  const keyboardBar = (
    <ComputerKeyboardBar
      active={inControl && !releasing}
      keyboardOnly={{ open: keyboardOn, onClose: () => setKeyboardOn(false) }}
      onCommand={(command) => {
        injectKeyboardCommands(keyboardGate.current.bridge.push(command));
      }}
    />
  );
  const placeholder =
    (running || !screenOriginError ? screenError : null) ??
    (unreachableScreen
      ? t`Could not load the desktop. This device cannot reach the screen URL.`
      : computerPreviewPlaceholder(computer?.state, booting, "takeControl"));
  // Booting shows in the preview; the header and Back stay, and leaving lets the boot finish.
  const bootPending = booting || computer?.state === "booting";
  const canRetry = !bootPending && (bootFailed || computer?.state === "error");
  const screenRetry = unreachableScreen || (running && screenOriginError && Boolean(screenError));
  function retryScreen() {
    // A pressed retry starts the screen's reconnects over, with their whole budget.
    screenReconnect.reset();
    void reloadScreen();
  }
  const releaseActions =
    computer?.takeoverRequested && hasControl ? (
      <ComputerReleaseActions takeoverRequested onRelease={releaseComputer} />
    ) : null;
  // Two fingers pinch the desktop larger or smaller while this person holds control.
  const pinch = Gesture.Pinch()
    .enabled(inControl)
    .runOnJS(true)
    .onStart(() => {
      zoom.current.start = zoom.current.scale;
    })
    .onUpdate((event) => {
      const scale = Math.min(
        DESKTOP_ZOOM.max,
        Math.max(DESKTOP_ZOOM.min, zoom.current.start * event.scale),
      );
      zoom.current.scale = scale;
      injectPage(desktopZoomScript(scale));
    });
  const screenFailed = () => {
    refreshController.invalidateScreen();
    setScreenOriginError(true);
    setScreenError(t`Could not load the desktop. This device cannot reach the screen URL.`);
  };

  return (
    // The full window's Modal is a child of this scroll view. A tap there must never just
    // dismiss the computer keyboard; only the keyboard button closes it.
    <ScrollView
      style={[{ flex: 1, backgroundColor: native.groupedPage }, sideInsets]}
      contentContainerStyle={{ padding: 24, gap: 16 }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="always"
    >
      {error || canRetry ? (
        <Text style={{ color: tokens.mutedForeground, fontSize: 15 }}>
          {error ?? t`Something went wrong while it was starting. Try again in a moment.`}
        </Text>
      ) : null}
      <View
        style={{
          height: 300,
          borderRadius: 16,
          borderCurve: "continuous",
          overflow: "hidden",
          backgroundColor: SCREEN.background,
        }}
      >
        {!computerOpen && foreground && running && embeddedScreenUrl && !screenError ? (
          <ScreenWebView
            key={screenReload}
            url={embeddedScreenUrl}
            interactive={false}
            onScreenState={onScreenState}
            onLoadStart={onScreenLoadStart}
            onRendererLost={() => void reloadScreen()}
            onError={screenFailed}
          />
        ) : (
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              padding: 16,
            }}
          >
            {bootPending ? <ActivityIndicator color={SCREEN.foreground} /> : null}
            <Text style={{ color: SCREEN.mutedForeground, textAlign: "center", fontSize: 15 }}>
              {computerOpen ? t`Open in full window` : placeholder}
            </Text>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={bootPending ? placeholder : t`Open in full window`}
          accessibilityState={{ disabled: bootPending, busy: bootPending }}
          disabled={bootPending}
          onPress={() => void openComputer({ takeControl: false })}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        />
        {screenRetry ? (
          <View
            pointerEvents="box-none"
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <NativeActionButton
              label={t`Retry screen`}
              prominence="primary"
              fill={false}
              onPress={retryScreen}
            />
          </View>
        ) : null}
      </View>
      <Text style={{ color: tokens.mutedForeground, fontSize: 15 }}>
        {controlLabel(computer, name)}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {canRetry ? (
          <NativeActionButton
            label={t`Try again`}
            prominence="primary"
            fill={false}
            onPress={() =>
              void bootComputer({ takeControl: false, showProgress: true, force: true }).catch(
                () => undefined,
              )
            }
          />
        ) : (
          <NativeActionButton
            label={t`Open in full window`}
            prominence="primary"
            fill={false}
            disabled={bootPending}
            onPress={() => void openComputer({ takeControl: false })}
          />
        )}
        {hasControl ? null : (
          <NativeActionButton
            label={t`Take control`}
            prominence="secondary"
            fill={false}
            disabled={bootPending}
            onPress={() => void openComputer({ takeControl: true })}
          />
        )}
      </View>
      <SettingsGroup
        footer={t`When this is off, the bot can't open a browser or use the computer.`}
      >
        <SettingsSwitch
          label={t`Let bots use this computer`}
          value={botsMayUse}
          disabled={!bot || access.pending}
          onChange={(allow) => access.run(allow)}
        />
      </SettingsGroup>
      {access.error ? (
        <Text style={{ color: tokens.destructive, fontSize: 13 }}>
          {errorText(access.error, t`Could not save`)}
        </Text>
      ) : null}
      {hasControl && computer?.shared ? (
        <Text
          testID="computer-shared-browser"
          style={{ color: tokens.mutedForeground, fontSize: 13 }}
        >
          {t`Sites you sign in to stay signed in for everyone in this space`}
        </Text>
      ) : null}

      <Modal
        visible={computerOpen}
        animationType="fade"
        presentationStyle="fullScreen"
        statusBarTranslucent
        supportedOrientations={["portrait", "landscape-left", "landscape-right"]}
        onRequestClose={() => setComputerOpen(false)}
      >
        <GestureHandlerRootView style={{ flex: 1 }}>
          <SafeAreaProvider initialMetrics={initialWindowMetrics}>
            <KeyboardAvoidingView
              behavior="height"
              style={{ flex: 1, backgroundColor: SCREEN.background }}
            >
              <ComputerSession
                avatar={
                  bot ? (
                    <BotAvatar
                      color={bot.color || botColors[3]}
                      avatarSet={bot.avatarSet}
                      identity={bot.id}
                      size={22}
                    />
                  ) : null
                }
                name={name}
                caption={controlLabel(computer, name)}
                inControl={inControl}
                takeControlDisabled={bootPending || releasing}
                running={running}
                trackpadOn={trackpadOn}
                keyboardOn={keyboardOn}
                screen={
                  foreground && loadedScreenUrl ? (
                    <GestureDetector gesture={pinch}>
                      <View style={{ flex: 1 }}>
                        <ScreenWebView
                          key={screenReload}
                          url={loadedScreenUrl}
                          interactive={hasControl}
                          nativeKeyboard={hasControl}
                          keyboardSession={keyboardSession}
                          webViewRef={screenWebViewRef}
                          onKeyboardMessage={(data) => {
                            const message = computerPageMessage(data);
                            if (message) {
                              if ("clipboard" in message) {
                                void Clipboard.setStringAsync(message.clipboard);
                                Alert.alert(t`Clipboard`, t`Copied to the phone`);
                              } else
                                Alert.alert(
                                  t`Clipboard`,
                                  t`Nothing was copied yet. Select text on the computer, copy it there, then try again.`,
                                );
                              return;
                            }
                            const gate = keyboardGate.current;
                            if (!isComputerKeyboardReadyMessage(data, String(gate.session))) return;
                            injectKeyboardCommands(gate.bridge.ready());
                          }}
                          onScreenState={onScreenState}
                          onLoadStart={onScreenLoadStart}
                          onRendererLost={() => void reloadScreen()}
                          onError={screenFailed}
                        />
                      </View>
                    </GestureDetector>
                  ) : (
                    <View
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        padding: 16,
                      }}
                    >
                      {bootPending ? <ActivityIndicator color={SCREEN.foreground} /> : null}
                    </View>
                  )
                }
                trackpad={
                  <ComputerTrackpad
                    onMove={(dx, dy) => injectPage(trackpadScripts.move(dx, dy))}
                    onClick={() => injectPage(trackpadScripts.click())}
                    onRightClick={() => injectPage(trackpadScripts.rightClick())}
                    onScroll={(dy) => injectPage(trackpadScripts.scroll(dy))}
                  />
                }
                keyboard={keyboardBar}
                releaseActions={releaseActions}
                fault={
                  screenRetry || (error && !bootPending && !loadedScreenUrl)
                    ? {
                        message: screenError ?? error ?? placeholder,
                        onRetry: retryScreen,
                      }
                    : null
                }
                onClose={() => {
                  setKeyboardOn(false);
                  setComputerOpen(false);
                }}
                onHelp={() => setHelpOpen(true)}
                onTakeControl={() =>
                  void bootComputer({ takeControl: true, showProgress: false }).catch(
                    () => undefined,
                  )
                }
                onToggleTrackpad={() => setTrackpadOn((on) => !on)}
                onToggleKeyboard={() => setKeyboardOn((on) => !on)}
                onMenu={onSessionMenu}
              />
            </KeyboardAvoidingView>
            <ComputerHelpSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </Modal>
    </ScrollView>
  );
}

function ComputerReleaseActions({
  takeoverRequested,
  onRelease,
}: {
  takeoverRequested: boolean;
  onRelease: (reason?: ComputerReleaseReason) => Promise<void>;
}) {
  const { t } = useLingui();
  const actions: Array<{ label: string; reason?: ComputerReleaseReason; primary?: boolean }> =
    takeoverRequested
      ? [
          { label: t`Skip`, reason: "skipped" },
          { label: t`I’m done`, reason: "done", primary: true },
        ]
      : [{ label: t`Hand back control` }];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {actions.map((action) => (
        <NativeActionButton
          key={action.label}
          label={action.label}
          prominence={action.primary ? "primary" : "secondary"}
          fill={false}
          style={{ alignSelf: "center" }}
          onPress={() => void onRelease(action.reason)}
        />
      ))}
    </View>
  );
}

function ScreenWebView({
  url,
  interactive,
  nativeKeyboard = false,
  keyboardSession,
  webViewRef,
  onKeyboardMessage,
  onScreenState,
  onLoadStart,
  onRendererLost,
  onError,
}: {
  url: string;
  interactive: boolean;
  nativeKeyboard?: boolean;
  keyboardSession?: string;
  webViewRef?: RefObject<WebView<object> | null>;
  onKeyboardMessage?: (data: string) => void;
  onScreenState?: (state: ScreenPageState) => void;
  onLoadStart?: () => void;
  onRendererLost?: () => void;
  onError: () => void;
}) {
  const tokens = useMobileTokens();
  const sourceUrl = useRef(url);
  sourceUrl.current = retainScreenSource(sourceUrl.current, url);
  const loadedSource = sourceUrl.current;
  const loadedPageUrl = useRef<string | null>(null);
  const reportStarted = useRef(false);
  const reportCallback = useRef(onScreenState);
  reportCallback.current = onScreenState;
  useEffect(() => {
    reportStarted.current = false;
  }, [loadedSource, nativeKeyboard]);
  // Only proxy pages report their state; one that never starts shows as failed.
  const pageLoad = useMemo(() => ({}), [loadedSource, nativeKeyboard]);
  useTimeout(
    () => {
      if (!reportStarted.current) reportCallback.current?.("failed");
    },
    isProxiedScreenPage(loadedSource) ? 15_000 : null,
    pageLoad,
  );
  return (
    <WebView
      ref={webViewRef}
      // Reload when control enables the native keyboard. The boot script only
      // runs on load, and a view-only page never attaches the key bridge.
      key={`${nativeKeyboard ? "keys" : "view"}:${sourceUrl.current}`}
      source={{ uri: sourceUrl.current }}
      injectedJavaScriptBeforeContentLoaded={
        nativeKeyboard ? NATIVE_COMPUTER_KEYBOARD_BOOT + CLIPBOARD_BRIDGE_SCRIPT : undefined
      }
      injectedJavaScript={
        nativeKeyboard && keyboardSession
          ? computerKeyboardReadyProbe(keyboardSession) +
            FIT_DESKTOP_SCRIPT +
            POINTER_GESTURES_SCRIPT +
            TRACKPAD_INSTALL_SCRIPT
          : undefined
      }
      onMessage={(event) => {
        const state = fromScreenPage(
          event.nativeEvent.url,
          sourceUrl.current,
          loadedPageUrl.current,
        )
          ? screenPageState(event.nativeEvent.data)
          : null;
        if (state) {
          if (state !== "loading") reportStarted.current = true;
          onScreenState?.(state);
        } else if (nativeKeyboard) onKeyboardMessage?.(event.nativeEvent.data);
      }}
      onLoadStart={(event) => {
        loadedPageUrl.current = event?.nativeEvent?.url ?? null;
        onLoadStart?.();
      }}
      style={{ flex: 1, backgroundColor: tokens.background }}
      pointerEvents={interactive ? "auto" : "none"}
      // A view-only screen is a picture: keep its page, including the hidden keyboard field,
      // out of VoiceOver and TalkBack.
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? "auto" : "no-hide-descendants"}
      javaScriptEnabled
      domStorageEnabled
      keyboardDisplayRequiresUserAction={false}
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      originWhitelist={["*"]}
      mixedContentMode="always"
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      overScrollMode="never"
      onError={onError}
      onHttpError={onError}
      onRenderProcessGone={onRendererLost}
      onContentProcessDidTerminate={onRendererLost}
    />
  );
}
