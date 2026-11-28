import { useRef, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import appMark from "../../assets/monochrome-icon.png";
import { layoutSparkDots, poseAt } from "../../lib/bots/spark-dot-geometry";
import type { SparkTrick } from "../../lib/bots/spark-tricks";
import {
  SPARK_FRENZY,
  SPARK_TRICK_MS,
  SPARK_TRICKS,
  trickBlinks,
  trickDots,
} from "../../lib/bots/spark-tricks";
import { hapticImpact, hapticSelection, hapticSuccess } from "../../lib/native/haptics";
import {
  native,
  useMobileTokens,
  useResolvedAppearance,
  useThemedStyles,
} from "../../lib/native/native";
import { sparkProductEnabled } from "../../lib/spark/product";
import { SparkDots, useDotClock } from "../bots/spark-dots";

const MARK = 56;
// The face of the 1024 px monochrome icon: a 480 px circle inside the silhouette, eyes included.
const CROP = { x: 272, y: 303, size: 480 };
const SCALE = MARK / CROP.size;

export function AppMark() {
  return sparkProductEnabled() ? <SparkAppMark /> : <IconMark />;
}

function IconMark() {
  const styles = useThemedStyles(createAppMarkStyles);
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.circle}
    >
      <Image source={appMark} style={styles.image} />
    </View>
  );
}

/** The mark's size: the app icon's character, a little larger than the old round face. */
const SIZE = MARK + 8;
/** Taps closer together than this count as one quick run. */
const QUICK_TAP_MS = 450;
/** This many quick taps in a row set off the frenzy. */
const FRENZY_TAPS = 3;

/**
 * SparkAI's mark: the app icon's halftone character in ink. Each tap plays its next trick
 * (a jelly jump, a swirl, a burst, a ripple) dot by dot, while it blinks, glances and its light
 * sweeps round. Quick taps don't swap the move: three in a row set off the frenzy. It rests
 * between taps, and Reduce Motion keeps it to a blink.
 */
function SparkAppMark() {
  const tokens = useMobileTokens();
  const ink = useResolvedAppearance();
  const reduce = useReducedMotion() === true;
  const plays = useRef(0);
  const [play, setPlay] = useState<{ trick: SparkTrick; started: number } | null>(null);
  const now = useDotClock(
    play ? { started: play.started, length: SPARK_TRICK_MS[play.trick] } : null,
    () => setPlay(null),
  );

  const lastTap = useRef(0);
  const streak = useRef(0);

  function begin(trick: SparkTrick) {
    setPlay({ trick, started: Date.now() });
  }

  function start() {
    const time = Date.now();
    streak.current = time - lastTap.current < QUICK_TAP_MS ? streak.current + 1 : 1;
    lastTap.current = time;
    // The frenzy plays out in full; taps during it change nothing.
    if (play?.trick === SPARK_FRENZY) return;
    if (streak.current >= FRENZY_TAPS) {
      streak.current = 0;
      hapticSuccess();
      begin(SPARK_FRENZY);
      return;
    }
    // A quick tap mid-trick builds toward the frenzy instead of swapping the move.
    if (play) {
      hapticSelection();
      return;
    }
    hapticImpact();
    const trick = SPARK_TRICKS[plays.current % SPARK_TRICKS.length]!;
    plays.current += 1;
    begin(trick);
  }

  const elapsed = play ? Math.max(0, now - play.started) : 0;
  const p = play ? Math.min(1, elapsed / SPARK_TRICK_MS[play.trick]) : 0;
  const rest = poseAt("idle", 0, true);
  const pose = play
    ? {
        ...(reduce ? rest : poseAt("working", elapsed / 1000, false)),
        blinking: trickBlinks(p, play.trick),
      }
    : rest;
  const body = layoutSparkDots("blob", SIZE, tokens.foreground, pose, ink);
  const dots = play && !reduce ? trickDots(body, SIZE, play.trick, p) : body;

  return (
    <Pressable
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onPress={start}
      hitSlop={12}
      style={{ alignSelf: "center", width: SIZE, height: SIZE }}
    >
      <SparkDots dots={dots} size={SIZE} />
    </Pressable>
  );
}

function createAppMarkStyles() {
  return StyleSheet.create({
    circle: {
      width: MARK,
      height: MARK,
      borderRadius: MARK / 2,
      overflow: "hidden",
      alignSelf: "center",
    },
    image: {
      position: "absolute",
      width: 1024 * SCALE,
      height: 1024 * SCALE,
      left: -CROP.x * SCALE,
      top: -CROP.y * SCALE,
      tintColor: native.label,
    },
  });
}
