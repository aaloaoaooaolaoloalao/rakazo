import { memo, useEffect, useRef, useState } from "react";
import { View } from "react-native";

/**
 * Set once a dot animation has seen the device fall behind 60 frames a second. From then on
 * every dot animation draws every other frame: still on time, at an even 30 frames a second
 * instead of stuttering.
 */
let behind = false;
/** Average gap between frames, in ms, past which the device counts as behind. */
const BEHIND_MS = 22;

/**
 * The time to draw a dot move at, updated each frame while `move` runs and left alone after.
 * Moves are timed by the clock, so a slower device shows fewer frames of the same motion,
 * never a smaller or longer one.
 */
export function useDotClock(
  move: { started: number; length: number } | null,
  onDone?: () => void,
): number {
  const [now, setNow] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  const started = move?.started;
  const length = move?.length;
  useEffect(() => {
    if (started === undefined || length === undefined) return;
    let frame = 0;
    let last = 0;
    let gap = 1000 / 60;
    let skip = false;
    const tick = (stamp: number) => {
      if (last) {
        gap = gap * 0.85 + (stamp - last) * 0.15;
        if (gap > BEHIND_MS) behind = true;
      }
      last = stamp;
      const time = Date.now();
      const finished = time - started >= length;
      skip = behind && !skip && !finished;
      if (!skip) setNow(time);
      if (finished) {
        done.current?.();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [started, length]);
  return now;
}

type DrawnDot = { key?: string; x: number; y: number; d: number; color: string };

/** Halftone dots as plain views. A dot that did not move since the last frame is not redrawn. */
export function SparkDots({ dots, size }: { dots: readonly DrawnDot[]; size: number }) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      {dots.map((dot, index) =>
        dot.d > 0.2 ? (
          <Dot
            key={dot.key ?? index}
            x={quarter(dot.x - dot.d / 2)}
            y={quarter(dot.y - dot.d / 2)}
            d={quarter(dot.d)}
            color={dot.color}
          />
        ) : null,
      )}
    </View>
  );
}

const Dot = memo(function Dot({
  x,
  y,
  d,
  color,
}: {
  x: number;
  y: number;
  d: number;
  color: string;
}) {
  return (
    <View
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: d,
        height: d,
        borderRadius: d,
        backgroundColor: color,
      }}
    />
  );
});

/** To the nearest quarter point: finer than a pixel moves, coarse enough to repeat. */
function quarter(value: number): number {
  return Math.round(value * 4) / 4;
}
