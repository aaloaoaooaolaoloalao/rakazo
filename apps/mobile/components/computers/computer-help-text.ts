import { useLingui } from "@lingui/react/macro";

/** The full-screen computer's help, shared by its sheet and its alert. */
export function useComputerHelpText() {
  const { t } = useLingui();
  return t`Tap the screen to click. With the trackpad, drag to move the pointer and tap to click. Two fingers scroll, a two-finger tap is a right click, and pinching zooms. Close the screen to give control back.`;
}
