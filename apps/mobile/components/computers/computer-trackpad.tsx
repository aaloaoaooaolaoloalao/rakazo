import { useLingui } from "@lingui/react/macro";
import { useRef } from "react";
import type { GestureResponderEvent } from "react-native";
import { StyleSheet, Text, View } from "react-native";

/** Below this much finger travel, lifting the fingers is a tap. */
const TAP_TRAVEL = 12;

/**
 * A trackpad floating over the full-screen computer: one finger moves the pointer and taps to
 * click, two fingers scroll, and a two-finger tap is a right click.
 */
export function ComputerTrackpad({
  onMove,
  onClick,
  onRightClick,
  onScroll,
}: {
  onMove: (dx: number, dy: number) => void;
  onClick: () => void;
  onRightClick: () => void;
  onScroll: (dy: number) => void;
}) {
  const { t } = useLingui();
  const gesture = useRef({
    points: new Map<string | number, { x: number; y: number }>(),
    peak: 0,
    travel: 0,
  });

  function begin(event: GestureResponderEvent) {
    const touches = event.nativeEvent.touches;
    const state = gesture.current;
    state.peak = Math.max(state.peak, touches.length);
    for (const touch of touches)
      state.points.set(touch.identifier, { x: touch.pageX, y: touch.pageY });
  }

  function move(event: GestureResponderEvent) {
    const touches = event.nativeEvent.touches;
    const state = gesture.current;
    state.peak = Math.max(state.peak, touches.length);
    let dx = 0;
    let dy = 0;
    for (const touch of touches) {
      const previous = state.points.get(touch.identifier) ?? { x: touch.pageX, y: touch.pageY };
      dx += touch.pageX - previous.x;
      dy += touch.pageY - previous.y;
      state.points.set(touch.identifier, { x: touch.pageX, y: touch.pageY });
    }
    if (touches.length >= 2) {
      const average = dy / touches.length;
      state.travel += Math.abs(average);
      if (Math.abs(average) > 0.5) onScroll(-average);
      return;
    }
    state.travel += Math.abs(dx) + Math.abs(dy);
    if (Math.abs(dx) + Math.abs(dy) > 0.4) onMove(dx, dy);
  }

  function end(event: GestureResponderEvent) {
    const state = gesture.current;
    for (const touch of event.nativeEvent.changedTouches) state.points.delete(touch.identifier);
    if (event.nativeEvent.touches.length > 0) return;
    if (state.travel < TAP_TRAVEL) {
      if (state.peak >= 2) onRightClick();
      else onClick();
    }
    gesture.current = {
      points: new Map<string | number, { x: number; y: number }>(),
      peak: 0,
      travel: 0,
    };
  }

  return (
    <View
      accessible
      accessibilityLabel={t`Trackpad`}
      accessibilityHint={t`Drag to move the pointer. Tap to click.`}
      style={styles.pad}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={begin}
      onResponderStart={begin}
      onResponderMove={move}
      onResponderEnd={end}
      onResponderRelease={end}
      onResponderTerminate={() => {
        gesture.current = {
          points: new Map<string | number, { x: number; y: number }>(),
          peak: 0,
          travel: 0,
        };
      }}
    >
      <Text style={styles.label} pointerEvents="none">
        {t`Trackpad`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: {
    height: 148,
    borderRadius: 22,
    borderCurve: "continuous",
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
  },
  label: { marginTop: 8, color: "rgba(255,255,255,0.72)", fontSize: 11, fontWeight: "500" },
});
