import { useLingui } from "@lingui/react/macro";
import { botColors, typeScale } from "@rakazo/ui-tokens";
import type { ComponentProps } from "react";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { translucentColor } from "../../lib/appearance/color";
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

/** With `bullet`, each feature is a small dot of that colour instead of its icon. */
export function PaywallFeatures({ bullet }: { bullet?: string } = {}) {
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
    <View style={bullet ? styles.bulletFeatures : styles.features}>
      {features.map((feature) =>
        bullet ? (
          <View key={feature.label} style={styles.bulletFeature}>
            <View style={[styles.bullet, { backgroundColor: bullet }]} />
            <Text style={[styles.bulletLabel, { color: tokens.foreground }]}>{feature.label}</Text>
          </View>
        ) : (
          <View key={feature.label} style={styles.feature}>
            <View
              style={[
                styles.featureIcon,
                { backgroundColor: translucentColor(feature.color, 0.16) },
              ]}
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
        ),
      )}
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

/** The store paywall's colours: its agent's, and a calm glow of a second bot colour behind it. */
export const PAYWALL_ACCENT = botColors[5];
export const PAYWALL_GLOW = botColors[0];
const RING_TURN_MS = 90_000;

/** A soft glow from the top of the screen, behind everything. */
export function PaywallBackdrop() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="paywall-backdrop" cx="50%" cy="22%" rx="85%" ry="55%">
            <Stop offset="0" stopColor={PAYWALL_GLOW} stopOpacity={0.24} />
            <Stop offset="0.55" stopColor={PAYWALL_GLOW} stopOpacity={0.07} />
            <Stop offset="1" stopColor={PAYWALL_GLOW} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#paywall-backdrop)" />
      </Svg>
    </View>
  );
}

/** Content fades out above the paywall's pinned purchase button instead of being cut off. */
export function PaywallFade() {
  const tokens = useMobileTokens();
  return (
    <View pointerEvents="none" style={styles.fade}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="paywall-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tokens.background} stopOpacity={0} />
            <Stop offset="1" stopColor={tokens.background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#paywall-fade)" />
      </Svg>
    </View>
  );
}

/** Rings of dots, made by a round cap on dashes of no length. */
function DotRing({ radius, dots, center }: { radius: number; dots: number; center: number }) {
  const gap = (2 * Math.PI * radius) / dots;
  return (
    <Circle
      cx={center}
      cy={center}
      r={radius}
      fill="none"
      stroke="url(#paywall-ring)"
      strokeWidth={3}
      strokeLinecap="round"
      strokeDasharray={`0 ${gap}`}
    />
  );
}

/** The paywall's agent, large and alive, inside slowly turning rings of dots. */
export function PaywallAgent({ size = 96 }: { size?: number }) {
  const tokens = useMobileTokens();
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    turn.value = withRepeat(withTiming(360, { duration: RING_TURN_MS, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [reduceMotion, turn]);
  const turning = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  const box = Math.round(size * 2);
  const center = box / 2;
  const glow = Math.round(size * 1.3);
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.agent, { width: box, height: box }]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, turning]}>
        <Svg width={box} height={box}>
          <Defs>
            <LinearGradient id="paywall-ring" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={tokens.foreground} stopOpacity={0.18} />
              <Stop offset="0.6" stopColor={tokens.foreground} stopOpacity={0.5} />
              <Stop offset="1" stopColor={PAYWALL_ACCENT} stopOpacity={0.95} />
            </LinearGradient>
          </Defs>
          <DotRing center={center} radius={center - 3} dots={44} />
          <DotRing center={center} radius={center - 17} dots={34} />
          <DotRing center={center} radius={center - 31} dots={26} />
        </Svg>
      </Animated.View>
      <View
        style={[
          styles.agentGlow,
          {
            width: glow,
            height: glow,
            borderRadius: glow / 2,
            backgroundColor: translucentColor(PAYWALL_ACCENT, 0.16),
          },
        ]}
      >
        <BotAvatar color={`${PAYWALL_ACCENT}::shape_2`} size={size} motion="live" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  agent: { alignItems: "center", justifyContent: "center" },
  fade: { position: "absolute", top: -36, start: 0, end: 0, height: 36 },
  agentGlow: { alignItems: "center", justifyContent: "center" },
  bulletFeatures: { gap: 10 },
  bulletFeature: { flexDirection: "row", alignItems: "center", gap: 10 },
  bullet: { width: 6, height: 6, borderRadius: 3 },
  bulletLabel: { ...typeScale.secondary, flex: 1 },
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
