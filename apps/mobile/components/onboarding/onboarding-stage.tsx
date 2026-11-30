import { botColors } from "@rakazo/ui-tokens";
import { useEffect } from "react";
import { View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import type { OnboardingPose, OnboardingStageKind } from "../../lib/onboarding/onboarding-poses";
import { ONBOARDING_CAST, posesFor, stageHeight } from "../../lib/onboarding/onboarding-poses";
import { SparkDotAvatar } from "../bots/spark-dot-avatar";

const SPRING = { duration: 700, dampingRatio: 0.7 } as const;
const AVATAR = 56;

function move(value: number, delay: number, reduced: boolean) {
  if (reduced) return withTiming(value, { duration: 200 });
  return withDelay(delay, withSpring(value, SPRING));
}

function CastMember({
  pose,
  delay,
  shape,
  color,
  width,
  height,
}: {
  pose: OnboardingPose;
  delay: number;
  shape: (typeof ONBOARDING_CAST)[number]["shape"];
  color: string;
  width: number;
  height: number;
}) {
  const reduced = useReducedMotion() === true;
  const x = useSharedValue(pose.x);
  const y = useSharedValue(pose.y);
  const scale = useSharedValue(pose.scale);
  const opacity = useSharedValue(pose.opacity);

  useEffect(() => {
    x.value = move(pose.x, delay, reduced);
    y.value = move(pose.y, delay, reduced);
    scale.value = move(pose.scale, delay, reduced);
    opacity.value = move(pose.opacity, delay, reduced);
  }, [delay, opacity, pose.opacity, pose.scale, pose.x, pose.y, reduced, scale, x, y]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: x.value * width * 0.5 },
      { translateY: y.value * height * 0.5 },
      { scale: scale.value },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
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
      <SparkDotAvatar shape={shape} color={color} size={AVATAR} mood={pose.mood} />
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

/** The four characters stay mounted. A new screen only changes their pose. */
export function OnboardingStage({
  kind,
  celebrate,
  width,
}: {
  kind: OnboardingStageKind;
  celebrate: boolean;
  width: number;
}) {
  const height = stageHeight(kind);
  const poses = posesFor(kind);
  return (
    <View pointerEvents="none" style={{ height, width }}>
      {ONBOARDING_CAST.map((member, index) => (
        <CastMember
          key={member.id}
          pose={poses[index] ?? poses[0]!}
          delay={index * 70}
          shape={member.shape}
          color={member.color}
          width={width}
          height={height}
        />
      ))}
      {celebrate ? <Burst /> : null}
    </View>
  );
}
