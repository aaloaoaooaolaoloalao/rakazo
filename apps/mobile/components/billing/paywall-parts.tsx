import { useLingui } from "@lingui/react/macro";
import { botColors, typeScale } from "@rakazo/ui-tokens";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { translucentColor } from "../../lib/appearance/color";
import { FORM_COLUMN_WIDTH } from "../../lib/layout/adaptive-layout";
import { useMobileTokens } from "../../lib/native/native";
import { openExternalUrl } from "../../lib/platform/open-url";
import { BotAvatar } from "../bots/bot-avatar";
import { NativeSymbol } from "../native/native-symbol";

export type SymbolName = ComponentProps<typeof NativeSymbol>["android"];

// Bots carry the app's only colour, so the paywall's colour is a small crew of them.
const CREW = [
  { color: botColors[4], shape: 1, size: 40 },
  { color: botColors[0], shape: 3, size: 52 },
  { color: botColors[1], shape: 0, size: 64 },
  { color: botColors[3], shape: 2, size: 52 },
  { color: botColors[6], shape: 4, size: 40 },
];

export function PaywallCrew() {
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.crew}
    >
      {CREW.map((bot, index) => (
        <View key={bot.color} style={[styles.crewBot, { zIndex: index === 2 ? 2 : index % 2 }]}>
          <BotAvatar
            color={`${bot.color}::shape_${bot.shape}`}
            size={bot.size}
            motion={index === 2 ? "live" : "static"}
          />
        </View>
      ))}
    </View>
  );
}

export function PaywallFeatures() {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const features: { label: string; ios: string; android: SymbolName; color: string }[] = [
    {
      label: t`Bots with their own computer`,
      ios: "desktopcomputer",
      android: "desktop-outline",
      color: botColors[2],
    },
    {
      label: t`Routines that run while you're away`,
      ios: "clock.arrow.circlepath",
      android: "time-outline",
      color: botColors[5],
    },
    {
      label: t`Web, desktop and mobile apps`,
      ios: "iphone",
      android: "phone-portrait-outline",
      color: botColors[0],
    },
  ];
  return (
    <View style={styles.features}>
      {features.map((feature) => (
        <View key={feature.label} style={styles.feature}>
          <View
            style={[styles.featureIcon, { backgroundColor: translucentColor(feature.color, 0.16) }]}
          >
            <NativeSymbol
              ios={feature.ios}
              android={feature.android}
              size={17}
              color={feature.color}
            />
          </View>
          <Text style={[styles.featureLabel, { color: tokens.foreground }]}>{feature.label}</Text>
        </View>
      ))}
    </View>
  );
}

export function LegalLink({ label, url }: { label: string; url: string }) {
  const tokens = useMobileTokens();
  return (
    <Pressable accessibilityRole="link" hitSlop={8} onPress={() => void openExternalUrl(url)}>
      <Text style={[styles.legalLabel, { color: tokens.mutedForeground }]}>{label}</Text>
    </Pressable>
  );
}

/** The layout both paywalls share, so the store one reads as the same screen. */
export const paywallStyles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  topBar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  content: {
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 28,
  },
  hero: { alignItems: "center", gap: 16 },
  title: { fontSize: 30, lineHeight: 36, fontWeight: "600", textAlign: "center" },
  lead: { ...typeScale.body, textAlign: "center" },
  footer: {
    gap: 10,
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 24,
  },
  stickyFooter: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  terms: { ...typeScale.caption, textAlign: "center" },
  legal: { flexDirection: "row", justifyContent: "center", gap: 24 },
  failed: { alignItems: "center", gap: 14, paddingHorizontal: 32 },
  done: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, paddingHorizontal: 32 },
});

const styles = StyleSheet.create({
  crew: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", height: 68 },
  crewBot: { marginHorizontal: -5 },
  features: { gap: 14 },
  feature: { flexDirection: "row", alignItems: "center", gap: 12 },
  featureIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  featureLabel: { ...typeScale.body, flex: 1 },
  legalLabel: { ...typeScale.footnote, textDecorationLine: "underline" },
});
