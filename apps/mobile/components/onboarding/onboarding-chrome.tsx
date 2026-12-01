import { useTimeout } from "@rakazo/chat-ui/hooks";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { I18nManager, Pressable, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useMobileTokens } from "../../lib/native/native";
import { GlassIconButton } from "../native/glass-icon-button";
import { NativeActionButton } from "../native/native-action-button";

export function OnboardingProgress({ step, total }: { step: number; total: number }) {
  const tokens = useMobileTokens();
  const reduced = useReducedMotion() === true;
  const width = useSharedValue(step / total);
  useEffect(() => {
    width.value = reduced
      ? withTiming(step / total, { duration: 200 })
      : withTiming(step / total, { duration: 450 });
  }, [reduced, step, total, width]);
  const fill = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: step }}
      style={{ height: 3, borderRadius: 2, backgroundColor: tokens.border, overflow: "hidden" }}
    >
      <Animated.View
        style={[{ height: 4, borderRadius: 2, backgroundColor: tokens.primary }, fill]}
      />
    </View>
  );
}

export function OnboardingTitleBlock({ title, body }: { title: string; body: string }) {
  const tokens = useMobileTokens();
  const reduced = useReducedMotion() === true;
  const opacity = useSharedValue(reduced ? 1 : 0);
  const offset = useSharedValue(reduced ? 0 : 12);
  useEffect(() => {
    if (reduced) {
      opacity.value = 1;
      offset.value = 0;
      return;
    }
    opacity.value = 0;
    offset.value = 12;
    opacity.value = withDelay(120, withTiming(1, { duration: 380 }));
    offset.value = withDelay(120, withTiming(0, { duration: 380 }));
  }, [body, offset, opacity, reduced, title]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: offset.value }],
  }));
  return (
    <Animated.View style={style}>
      <Text
        style={{ color: tokens.foreground, fontSize: 24, fontWeight: "600", textAlign: "auto" }}
      >
        {title}
      </Text>
      <Text
        style={{ color: tokens.mutedForeground, fontSize: 16, marginTop: 6, textAlign: "auto" }}
      >
        {body}
      </Text>
    </Animated.View>
  );
}

export function OnboardingContinue({
  label,
  disabled,
  busy,
  wait,
  stepKey,
  onPress,
}: {
  label: string;
  disabled: boolean;
  busy: boolean;
  wait: boolean;
  stepKey: number;
  onPress: () => void;
}) {
  const reduced = useReducedMotion() === true;
  const [ready, setReady] = useState(!wait || reduced);
  useTimeout(() => setReady(true), wait && !reduced ? 800 : null, stepKey);
  useEffect(() => {
    setReady(!wait || reduced);
  }, [reduced, stepKey, wait]);
  const shown = useSharedValue(ready ? 1 : 0);
  const rise = useSharedValue(ready || reduced ? 0 : 14);
  useEffect(() => {
    if (reduced) {
      shown.value = ready ? 1 : 0;
      rise.value = 0;
      return;
    }
    shown.value = withSpring(ready ? 1 : 0, { duration: 500, dampingRatio: 0.65 });
    rise.value = withSpring(ready ? 0 : 14, { duration: 500, dampingRatio: 0.65 });
  }, [ready, reduced, rise, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: rise.value }],
  }));
  return (
    <Animated.View pointerEvents={ready ? "auto" : "none"} style={style}>
      <NativeActionButton
        fill
        busy={busy}
        disabled={disabled || !ready}
        label={label}
        onPress={onPress}
        style={{ minHeight: 48, borderRadius: 24 }}
      />
    </Animated.View>
  );
}

export function OnboardingTopBar({
  showBack,
  showSkip,
  backLabel,
  skipLabel,
  onBack,
  onSkip,
}: {
  showBack: boolean;
  showSkip: boolean;
  backLabel: string;
  skipLabel: string;
  onBack: () => void;
  onSkip: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        minHeight: 40,
      }}
    >
      {showBack ? (
        <GlassIconButton
          accessibilityLabel={backLabel}
          ios={I18nManager.isRTL ? "chevron.right" : "chevron.left"}
          android={I18nManager.isRTL ? "chevron-forward" : "chevron-back"}
          onPress={onBack}
        />
      ) : (
        <View style={{ width: 40 }} />
      )}
      {showSkip ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={skipLabel}
          hitSlop={8}
          onPress={onSkip}
        >
          <SkipLabel label={skipLabel} />
        </Pressable>
      ) : (
        <View style={{ width: 40 }} />
      )}
    </View>
  );
}

function SkipLabel({ label }: { label: string }) {
  const tokens = useMobileTokens();
  return <Text style={{ color: tokens.mutedForeground, fontSize: 17 }}>{label}</Text>;
}

export function OnboardingScreenMotion({
  stepKey,
  forward,
  children,
}: {
  stepKey: number;
  forward: boolean;
  children: ReactNode;
}) {
  const reduced = useReducedMotion() === true;
  const leading = I18nManager.isRTL ? -1 : 1;
  const inset = (forward ? 56 : -56) * leading;
  return (
    <Animated.View
      key={stepKey}
      entering={reduced ? fade(true) : travel(inset, 0.97, true)}
      exiting={reduced ? fade(false) : travel(-inset * 0.6, 0.99, false)}
      style={{ flexGrow: 1 }}
    >
      {children}
    </Animated.View>
  );
}

function fade(entering: boolean) {
  return () => {
    "worklet";
    return {
      initialValues: { opacity: entering ? 0 : 1 },
      animations: { opacity: withTiming(entering ? 1 : 0, { duration: 200 }) },
    };
  };
}

function travel(x: number, fromScale: number, entering: boolean) {
  return (values: { targetOriginX?: number; currentOriginX?: number }) => {
    "worklet";
    // A screen that is leaving reports where it is now; only one arriving has a target.
    const origin = (entering ? values.targetOriginX : values.currentOriginX) ?? 0;
    const startScale = entering ? fromScale : 1;
    const endScale = entering ? 1 : fromScale;
    return {
      initialValues: {
        originX: entering ? origin + x : origin,
        opacity: entering ? 0 : 1,
        transform: [{ scale: startScale }],
      },
      animations: {
        originX: withTiming(entering ? origin : origin + x, { duration: 360 }),
        opacity: withTiming(entering ? 1 : 0, { duration: 360 }),
        transform: [{ scale: withTiming(endScale, { duration: 360 }) }],
      },
    };
  };
}
