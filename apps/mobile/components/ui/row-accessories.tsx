import { I18nManager } from "react-native";
import { native } from "../../lib/native/native";
import { NativeSymbol } from "../native/native-symbol";

/**
 * A horizontal chevron in the reading direction. SF Symbols do not mirror `chevron.right`
 * here, so an RTL layout has to ask for the other glyph.
 */
export function readingChevron(pointing: "forward" | "back"): {
  ios: "chevron.left" | "chevron.right";
  android: "chevron-back" | "chevron-forward";
} {
  const towardStart = I18nManager.isRTL ? pointing === "forward" : pointing === "back";
  return towardStart
    ? { ios: "chevron.left", android: "chevron-back" }
    : { ios: "chevron.right", android: "chevron-forward" };
}

/** Trailing disclosure chevron for list rows; points down while a section is expanded. */
export function Chevron({ expanded }: { expanded?: boolean }) {
  const forward = readingChevron("forward");
  return (
    <NativeSymbol
      android={expanded ? "chevron-down" : forward.android}
      color={native.tertiaryLabel}
      ios={expanded ? "chevron.down" : forward.ios}
      size={14}
    />
  );
}

/** Trailing mark on the selected row of a list. */
export function Checkmark() {
  return <NativeSymbol android="checkmark" color={native.label} ios="checkmark" size={16} />;
}
