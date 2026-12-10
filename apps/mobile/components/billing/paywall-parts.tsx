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

/**
 * What the subscription includes. `plain` draws one quiet row per feature in the ink colour,
 * for screens whose colour already comes from their agent.
 */
export function PaywallFeatures({ plain = false }: { plain?: boolean } = {}) {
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
    <View style={plain ? undefined : styles.features}>
      {features.map((feature, index) => {
        const color = plain ? tokens.foreground : feature.color;
        return (
          <View
            key={feature.label}
            style={[
              styles.feature,
              plain && styles.plainFeature,
              plain &&
                index > 0 && {
                  borderTopColor: tokens.border,
                  borderTopWidth: StyleSheet.hairlineWidth,
                },
            ]}
          >
            <View
              style={[
                plain ? styles.plainIcon : styles.featureIcon,
                { backgroundColor: translucentColor(color, plain ? 0.08 : 0.16) },
              ]}
            >
              <NativeSymbol ios={feature.ios} android={feature.android} size={17} color={color} />
            </View>
            <Text
              style={[
                plain ? styles.plainLabel : styles.featureLabel,
                { color: tokens.foreground },
              ]}
            >
              {feature.label}
            </Text>
          </View>
        );
      })}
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

/** The top of the page fades out under the floating Close and Restore buttons. */
export function PaywallTopFade({ height }: { height: number }) {
  const tokens = useMobileTokens();
  return (
    <View pointerEvents="none" style={[styles.topFade, { height }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="paywall-top-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={tokens.background} stopOpacity={0.95} />
            <Stop offset="0.7" stopColor={tokens.background} stopOpacity={0.7} />
            <Stop offset="1" stopColor={tokens.background} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#paywall-top-fade)" />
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
  topFade: { position: "absolute", top: 0, start: 0, end: 0 },
  fade: { position: "absolute", top: -36, start: 0, end: 0, height: 36 },
  agentGlow: { alignItems: "center", justifyContent: "center" },
  plainFeature: { paddingVertical: 14 },
  plainIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  plainLabel: { ...typeScale.body, fontWeight: "600", flex: 1 },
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
