import type { MenuAction } from "@expo/ui/community/menu";
import { MenuView } from "@expo/ui/community/menu";
import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { mobilePalette } from "../../lib/appearance/appearance";
import { GlassIconButton } from "../native/glass-icon-button";
import { GlassSurface } from "../native/glass-surface";
import { NativeActionButton } from "../native/native-action-button";
import { NativeSymbol } from "../native/native-symbol";

const ROUND = 52;
/** The session stays dark whatever the app's appearance, as a screen being watched does. */
const DARK = mobilePalette("dark");
const WHITE = DARK.foreground;

export type ComputerSessionMenuAction =
  | "resetView"
  | "reloadScreen"
  | "recenter"
  | "stop"
  | "reset"
  | "paste"
  | "copy";

/**
 * The full-screen computer's floating chrome over its screen: close, whose computer it is and
 * who holds control, help and more actions on top; while in control the clipboard, trackpad and
 * keyboard below, and otherwise Take control.
 */
export function ComputerSession({
  avatar,
  name,
  caption,
  inControl,
  takeControlDisabled,
  running,
  trackpadOn,
  keyboardOn,
  screen,
  trackpad,
  keyboard,
  releaseActions,
  fault,
  onClose,
  onHelp,
  onTakeControl,
  onToggleTrackpad,
  onToggleKeyboard,
  onMenu,
}: {
  /** The bot's avatar beside its name, once the bot is read. */
  avatar: ReactNode;
  name: string;
  caption: string;
  inControl: boolean;
  takeControlDisabled: boolean;
  running: boolean;
  trackpadOn: boolean;
  keyboardOn: boolean;
  screen: ReactNode;
  trackpad: ReactNode;
  keyboard: ReactNode;
  /** Skip and I'm done, while the bot asked for someone to take over. */
  releaseActions: ReactNode;
  fault: { message: string; onRetry: () => void } | null;
  onClose: () => void;
  onHelp: () => void;
  onTakeControl: () => void;
  onToggleTrackpad: () => void;
  onToggleKeyboard: () => void;
  onMenu: (action: ComputerSessionMenuAction) => void;
}) {
  const { t } = useLingui();
  const moreActions: MenuAction[] = [
    {
      id: "view",
      title: "",
      displayInline: true,
      subactions: [
        { id: "resetView", title: t`Reset view`, image: "arrow.counterclockwise" },
        { id: "reloadScreen", title: t`Reload screen`, image: "arrow.clockwise" },
        { id: "recenter", title: t`Recenter pointer`, image: "dot.scope" },
      ],
    },
    {
      id: "maintenance",
      title: "",
      displayInline: true,
      subactions: [
        ...(running
          ? [{ id: "stop", title: t`Stop computer`, attributes: { destructive: true } }]
          : []),
        { id: "reset", title: t`Reset computer`, attributes: { destructive: true } },
      ],
    },
  ];

  return (
    <View style={styles.root}>
      <View style={StyleSheet.absoluteFill}>{screen}</View>
      {inControl && trackpadOn && !keyboardOn ? (
        <View style={styles.trackpad} pointerEvents="box-none">
          {trackpad}
        </View>
      ) : null}
      <SafeAreaView style={styles.chrome} pointerEvents="box-none">
        <View style={styles.topRow} pointerEvents="box-none">
          <GlassIconButton
            accessibilityLabel={t`Close computer`}
            onPress={onClose}
            ios="xmark"
            android="close"
            size={ROUND}
            color={WHITE}
          />
          <GlassSurface style={styles.capsule} fallbackStyle={styles.capsuleFallback}>
            <View accessible accessibilityLabel={`${name}, ${caption}`} style={styles.capsuleRow}>
              {avatar}
              <View style={styles.capsuleText}>
                <Text numberOfLines={1} style={styles.name}>
                  {name}
                </Text>
                <Text numberOfLines={1} style={styles.caption}>
                  {caption}
                </Text>
              </View>
            </View>
          </GlassSurface>
          <View style={styles.cluster}>
            <GlassIconButton
              accessibilityLabel={t`Help`}
              onPress={onHelp}
              ios="questionmark"
              android="help"
              size={ROUND}
              color={WHITE}
            />
            <SessionMenu
              label={t`More options`}
              symbol="ellipsis"
              actions={moreActions}
              onAction={onMenu}
            />
          </View>
        </View>
        <View style={styles.spacer} pointerEvents="none" />
        {releaseActions ? <View style={styles.dock}>{releaseActions}</View> : null}
        {inControl ? (
          <View style={styles.dock}>
            <SessionMenu
              label={t`Clipboard`}
              symbol="doc.on.clipboard"
              actions={[
                { id: "paste", title: t`Paste from phone`, image: "doc.on.clipboard" },
                { id: "copy", title: t`Copy to phone`, image: "square.and.arrow.down" },
              ]}
              onAction={onMenu}
            />
            <GlassIconButton
              accessibilityLabel={t`Trackpad`}
              onPress={onToggleTrackpad}
              ios="hand.draw"
              android="hand-left-outline"
              size={ROUND}
              color={WHITE}
              selected={trackpadOn}
            />
            <GlassIconButton
              accessibilityLabel={keyboardOn ? t`Hide keyboard` : t`Show keyboard`}
              onPress={onToggleKeyboard}
              ios={keyboardOn ? "keyboard.chevron.compact.down" : "keyboard"}
              android="keypad-outline"
              size={ROUND}
              color={WHITE}
              selected={keyboardOn}
            />
          </View>
        ) : (
          <View style={styles.dock}>
            <NativeActionButton
              label={t`Take control`}
              prominence="primary"
              fill={false}
              disabled={takeControlDisabled}
              onPress={onTakeControl}
            />
          </View>
        )}
      </SafeAreaView>
      {inControl ? keyboard : null}
      {fault ? (
        <View style={styles.faultLayer} pointerEvents="box-none">
          <GlassSurface
            shape="roundedRectangle"
            cornerRadius={20}
            style={styles.fault}
            fallbackStyle={styles.faultFallback}
          >
            <View style={styles.faultBody}>
              <NativeSymbol
                ios="exclamationmark.triangle"
                android="warning-outline"
                size={24}
                color={WHITE}
              />
              <Text style={styles.faultText}>{fault.message}</Text>
              <NativeActionButton
                label={t`Retry screen`}
                prominence="primary"
                fill={false}
                onPress={fault.onRetry}
              />
            </View>
          </GlassSurface>
        </View>
      ) : null}
    </View>
  );
}

function SessionMenu({
  label,
  symbol,
  actions,
  onAction,
}: {
  label: string;
  symbol: string;
  actions: MenuAction[];
  onAction: (action: ComputerSessionMenuAction) => void;
}) {
  return (
    <MenuView
      actions={actions}
      onPressAction={(event) => onAction(event.nativeEvent.event as ComputerSessionMenuAction)}
      colorScheme="dark"
    >
      <GlassSurface shape="circle" style={styles.round} fallbackStyle={styles.roundFallback}>
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
          style={styles.roundIcon}
        >
          <NativeSymbol ios={symbol} android="ellipsis-horizontal" size={17} color={WHITE} />
        </View>
      </GlassSurface>
    </MenuView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", backgroundColor: DARK.background },
  chrome: {
    ...StyleSheet.absoluteFill,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  topRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  cluster: { flexDirection: "row", alignItems: "center", gap: 10 },
  capsule: { flex: 1, minHeight: 44, borderRadius: 22 },
  capsuleFallback: { backgroundColor: "rgba(255,255,255,0.12)" },
  capsuleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  capsuleText: { flexShrink: 1 },
  name: { color: WHITE, fontSize: 15, fontWeight: "600" },
  caption: { color: "rgba(255,255,255,0.72)", fontSize: 11 },
  spacer: { flex: 1 },
  dock: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
  },
  trackpad: { position: "absolute", left: 20, right: 20, bottom: 108 },
  round: { width: ROUND, height: ROUND },
  roundFallback: { borderRadius: ROUND / 2, backgroundColor: "rgba(255,255,255,0.12)" },
  roundIcon: { flex: 1, alignItems: "center", justifyContent: "center" },
  faultLayer: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  fault: { maxWidth: 320 },
  faultFallback: { borderRadius: 20, backgroundColor: "rgba(255,255,255,0.12)" },
  faultBody: { padding: 20, gap: 12, alignItems: "center" },
  faultText: { color: WHITE, textAlign: "center" },
});
