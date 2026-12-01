import { botColors } from "@rakazo/ui-tokens";
import { useEffect } from "react";
import { useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useMobileTokens } from "../../lib/native/native";
import { SparkDotAvatar } from "../bots/spark-dot-avatar";
import type { OnboardingStageTarget } from "./onboarding-stage";

const BIG = 168;
const HOLD_MS = 700;

/**
 * The opening: the main character fills the screen, then shrinks to where it stands on the first
 * screen while the rest fades in around it.
 */
export function OnboardingIntro({
  target,
  onDone,
}: {
  /** Where the character lands. The shrink waits until the stage has been measured. */
  target: OnboardingStageTarget | null;
  onDone: () => void;
}) {
  const tokens = useMobileTokens();
  const { width, height } = useWindowDimensions();
  const appear = useSharedValue(0);
  const fly = useSharedValue(0);

  useEffect(() => {
    appear.value = withSpring(1, { duration: 650, dampingRatio: 0.6 });
  }, [appear]);

  useEffect(() => {
    if (!target) return;
    fly.value = withDelay(
      HOLD_MS,
      withTiming(1, { duration: 800, easing: Easing.inOut(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
    );
  }, [fly, onDone, target]);

  const backdrop = useAnimatedStyle(() => ({ opacity: 1 - fly.value }));
  const mark = useAnimatedStyle(() => {
    const end = target ? target.size / BIG : 1;
    return {
      opacity: Math.min(1, appear.value * 1.6),
      transform: [
        { translateX: target ? (target.x - width / 2) * fly.value : 0 },
        { translateY: target ? (target.y - height / 2) * fly.value : 0 },
        { scale: (0.45 + 0.55 * appear.value) * (1 + (end - 1) * fly.value) },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="auto"
      style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 20 }}
    >
      <Animated.View
        style={[
          { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
          { backgroundColor: tokens.background },
          backdrop,
        ]}
      />
      <Animated.View
        style={[
          {
            position: "absolute",
            left: width / 2 - BIG / 2,
            top: height / 2 - BIG / 2,
            width: BIG,
            height: BIG,
          },
          mark,
        ]}
      >
        <SparkDotAvatar shape="blob" color={botColors[4]} size={BIG} mood="working" />
      </Animated.View>
    </Animated.View>
  );
}
