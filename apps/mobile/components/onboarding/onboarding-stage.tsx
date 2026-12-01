import { useTimeout } from "@rakazo/chat-ui/hooks";
import { botColors } from "@rakazo/ui-tokens";
import type { ComponentRef } from "react";
import { useEffect, useRef, useState } from "react";
import { I18nManager, Pressable, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { hapticImpact } from "../../lib/native/haptics";
import type { OnboardingPose, OnboardingStageKind } from "../../lib/onboarding/onboarding-poses";
import { ONBOARDING_CAST, posesFor, stageHeight } from "../../lib/onboarding/onboarding-poses";
import { SparkDotAvatar } from "../bots/spark-dot-avatar";

const SPRING = { duration: 700, dampingRatio: 0.7 } as const;
export const ONBOARDING_AVATAR = 56;
const AVATAR = ONBOARDING_AVATAR;
/** Poses are written left to right; a right-to-left layout mirrors them. */
const SIDE = I18nManager.isRTL ? -1 : 1;

/** Where the main character stands on the stage, in window coordinates. */
export type OnboardingStageTarget = { x: number; y: number; size: number };

function move(value: number, delay: number, reduced: boolean) {
  if (reduced) return withTiming(value, { duration: 200 });
  return withDelay(delay, withSpring(value, SPRING));
}

/** Each character drifts a little on its own path, so the stage is never still. */
function drift(range: number, duration: number, start: number) {
  const slow = { duration, easing: Easing.inOut(Easing.sin) };
  return withDelay(start, withRepeat(withTiming(range, slow), -1, true));
}

function CastMember({
  pose,
  origin,
  index,
  delay,
  shape,
  color,
  width,
  height,
  hold,
}: {
  pose: OnboardingPose;
  /** The main character's pose: the others fly out of it when the intro is over. */
  origin: OnboardingPose;
  index: number;
  delay: number;
  shape: (typeof ONBOARDING_CAST)[number]["shape"];
  color: string;
  width: number;
  height: number;
  /** Stays out of sight while the intro plays. */
  hold: boolean;
}) {
  const reduced = useReducedMotion() === true;
  const lead = index === 0;
  const x = useSharedValue(hold && !lead ? origin.x : pose.x);
  const y = useSharedValue(hold && !lead ? origin.y : pose.y);
  const scale = useSharedValue(hold && !lead ? origin.scale * 0.3 : pose.scale);
  const opacity = useSharedValue(hold ? 0 : pose.opacity);
  const driftX = useSharedValue(reduced ? 0 : -(6 + index * 2));
  const driftY = useSharedValue(reduced ? 0 : -(5 + index * 2));
  const tilt = useSharedValue(0);
  const pop = useSharedValue(1);
  const [blink, setBlink] = useState(false);
  const wasHeld = useRef(hold);

  useEffect(() => {
    if (hold) return;
    if (wasHeld.current && lead) {
      // The intro's character lands here, so this one appears at once, already in place.
      opacity.value = pose.opacity;
    } else {
      opacity.value = move(pose.opacity, delay, reduced);
    }
    wasHeld.current = false;
    x.value = move(pose.x, delay, reduced);
    y.value = move(pose.y, delay, reduced);
    scale.value = move(pose.scale, delay, reduced);
  }, [delay, hold, lead, opacity, pose.opacity, pose.scale, pose.x, pose.y, reduced, scale, x, y]);

  useEffect(() => {
    if (reduced) return;
    const reach = 6 + index * 2;
    driftX.value = drift(reach, 2600 + index * 470, index * 180);
    driftY.value = drift(5 + index * 2, 3100 + index * 390, index * 260);
  }, [driftX, driftY, index, reduced]);

  useTimeout(() => setBlink(false), blink ? 320 : null, blink);

  function wiggle() {
    hapticImpact();
    setBlink(true);
    if (reduced) return;
    tilt.value = withSequence(
      withTiming(-14, { duration: 60 }),
      withTiming(14, { duration: 100 }),
      withTiming(-10, { duration: 100 }),
      withTiming(8, { duration: 100 }),
      withTiming(0, { duration: 90 }),
    );
    pop.value = withSequence(
      withSpring(1.22, { duration: 160 }),
      withSpring(1, { duration: 480, dampingRatio: 0.4 }),
    );
  }

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: x.value * SIDE * width * 0.5 + driftX.value },
      { translateY: y.value * height * 0.5 + driftY.value },
      { scale: scale.value * pop.value },
      { rotate: `${tilt.value}deg` },
    ],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: width / 2 - AVATAR / 2,
          top: height / 2 - AVATAR / 2,
          width: AVATAR,
          height: AVATAR,
        },
        style,
      ]}
    >
      <Pressable
        accessible={false}
        hitSlop={10}
        onPress={wiggle}
        style={{ width: AVATAR, height: AVATAR }}
      >
        <SparkDotAvatar
          shape={shape}
          color={color}
          size={AVATAR}
          mood={pose.opacity > 0.5 ? "working" : "idle"}
          blink={blink}
        />
      </Pressable>
    </Animated.View>
  );
}

function Burst() {
  const reduced = useReducedMotion() === true;
  const opacity = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    opacity.value = reduced ? 1 : withTiming(1, { duration: 280 });
  }, [opacity, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const dots = [
    { x: -70, y: -40, color: botColors[4] },
    { x: 76, y: -28, color: botColors[1] },
    { x: -40, y: 56, color: botColors[3] },
    { x: 48, y: 48, color: botColors[0] },
    { x: 0, y: -64, color: botColors[5] },
  ];
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }, style]}
    >
      {dots.map((dot) => (
        <View
          key={`${dot.x}:${dot.y}`}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            marginLeft: dot.x,
            marginTop: dot.y,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: dot.color,
          }}
        />
      ))}
    </Animated.View>
  );
}

/** Where the main character is on screen for a stage of this kind, once the stage is measured. */
export function stageTarget(
  kind: OnboardingStageKind,
  box: { x: number; y: number; width: number; height: number },
): OnboardingStageTarget {
  const lead = posesFor(kind)[0];
  return {
    x: box.x + box.width / 2 + (lead?.x ?? 0) * SIDE * box.width * 0.5,
    y: box.y + box.height / 2 + (lead?.y ?? 0) * box.height * 0.5,
    size: AVATAR * (lead?.scale ?? 1),
  };
}

/**
 * The four characters stay mounted. A new screen only changes their pose. They drift on their
 * own, work, and shake when tapped.
 */
export function OnboardingStage({
  kind,
  celebrate,
  width,
  hold,
  onMeasured,
}: {
  kind: OnboardingStageKind;
  celebrate: boolean;
  width: number;
  /** True while the intro plays: the characters wait out of sight. */
  hold: boolean;
  onMeasured: (target: OnboardingStageTarget) => void;
}) {
  const height = stageHeight(kind);
  const poses = posesFor(kind);
  const box = useRef<ComponentRef<typeof View>>(null);
  return (
    <View
      ref={box}
      pointerEvents="box-none"
      style={{ height, width }}
      onLayout={() =>
        box.current?.measureInWindow((x, y, measuredWidth, measuredHeight) => {
          if (measuredWidth > 0)
            onMeasured(stageTarget(kind, { x, y, width: measuredWidth, height: measuredHeight }));
        })
      }
    >
      {ONBOARDING_CAST.map((member, index) => (
        <CastMember
          key={member.id}
          pose={poses[index] ?? poses[0]!}
          origin={poses[0]!}
          index={index}
          delay={index * 70}
          shape={member.shape}
          color={member.color}
          width={width}
          height={height}
          hold={hold}
        />
      ))}
      {celebrate ? <Burst /> : null}
    </View>
  );
}
