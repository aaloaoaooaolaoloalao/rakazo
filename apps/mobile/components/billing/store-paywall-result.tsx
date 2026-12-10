import { useLingui } from "@lingui/react/macro";
import { typeScale } from "@rakazo/ui-tokens";
import type { ReactNode } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { translucentColor } from "../../lib/appearance/color";
import { FORM_COLUMN_WIDTH } from "../../lib/layout/adaptive-layout";
import { useContentBottomInset } from "../../lib/layout/content-bottom-inset";
import { useMobileTokens } from "../../lib/native/native";
import { NativeActionButton } from "../native/native-action-button";
import { NativeSymbol } from "../native/native-symbol";
import { PAYWALL_ACCENT, PAYWALL_GLOW, PaywallAgent, PaywallBackdrop } from "./paywall-parts";

type Row = { label: string; mark: "check" | number };

function ResultScreen({
  title,
  lead,
  rows,
  top,
  children,
}: {
  title: string;
  lead: string;
  rows: Row[];
  top?: ReactNode;
  children: ReactNode;
}) {
  const tokens = useMobileTokens();
  const insets = useSafeAreaInsets();
  const contentBottomInset = useContentBottomInset();
  return (
    <View style={[styles.screen, { backgroundColor: tokens.background }]}>
      <PaywallBackdrop />
      <View style={[styles.topBar, { paddingTop: insets.top, height: insets.top + 52 }]}>
        {top}
      </View>
      <View style={styles.body}>
        <PaywallAgent />
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={[styles.title, { color: tokens.foreground }]}>
            {title}
          </Text>
          <Text style={[styles.lead, { color: tokens.mutedForeground }]}>{lead}</Text>
        </View>
        <View
          style={[
            styles.list,
            { backgroundColor: translucentColor(tokens.card, 0.7), borderColor: tokens.border },
          ]}
        >
          {rows.map((row, index) => (
            <View
              key={row.label}
              style={[
                styles.row,
                index > 0 && {
                  borderTopColor: tokens.border,
                  borderTopWidth: StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Mark mark={row.mark} />
              <Text style={[styles.rowLabel, { color: tokens.foreground }]}>{row.label}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={[styles.footer, { paddingBottom: contentBottomInset + 8 }]}>{children}</View>
    </View>
  );
}

function Mark({ mark }: { mark: Row["mark"] }) {
  const color = mark === "check" ? PAYWALL_GLOW : PAYWALL_ACCENT;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.mark, { backgroundColor: translucentColor(color, 0.18) }]}
    >
      {mark === "check" ? (
        <NativeSymbol ios="checkmark" android="checkmark" size={13} color={color} />
      ) : (
        <Text style={[styles.markNumber, { color }]}>{mark}</Text>
      )}
    </View>
  );
}

/** Shown once the store confirms the subscription. */
export function PaywallDone({ trial, onDone }: { trial: boolean; onDone: () => void }) {
  const { t } = useLingui();
  return (
    <ResultScreen
      title={trial ? t`Your free trial has started.` : t`You're all set.`}
      lead={t`Your bots are ready to work.`}
      rows={[
        { label: trial ? t`Free trial active` : t`Payment confirmed`, mark: "check" },
        { label: t`Subscription active`, mark: "check" },
      ]}
    >
      <NativeActionButton label={t`Let's go`} onPress={onDone} />
    </ResultScreen>
  );
}

/** Shown when the store did not complete the purchase. */
export function PaywallFailed({
  busy,
  onRetry,
  onBack,
  close,
}: {
  busy: boolean;
  onRetry: () => void;
  onBack: () => void;
  close: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <ResultScreen
      title={t`Payment didn't go through.`}
      lead={t`The subscription didn't start.`}
      rows={[
        {
          label:
            Platform.OS === "ios"
              ? t`Check the payment method in your Apple ID`
              : t`Check the payment method in your Google account`,
          mark: 1,
        },
        { label: t`Make sure you're online`, mark: 2 },
      ]}
      top={close}
    >
      <NativeActionButton label={t`Try again`} busy={busy} disabled={busy} onPress={onRetry} />
      <NativeActionButton label={t`Back to plan`} variant="text" fill onPress={onBack} />
    </ResultScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  body: {
    flex: 1,
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 24,
  },
  copy: { alignItems: "center", gap: 8 },
  title: { fontSize: 34, lineHeight: 40, fontWeight: "700", textAlign: "center" },
  lead: { ...typeScale.body, textAlign: "center" },
  list: {
    alignSelf: "stretch",
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 15 },
  rowLabel: { ...typeScale.secondary, flex: 1 },
  mark: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  markNumber: { ...typeScale.footnote, fontWeight: "700" },
  footer: {
    gap: 6,
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 12,
  },
});
