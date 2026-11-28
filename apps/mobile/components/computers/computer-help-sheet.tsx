import { useLingui } from "@lingui/react/macro";
import { useEffect } from "react";
import { Alert } from "react-native";
import { useComputerHelpText } from "./computer-help-text";

/** How to work the full-screen computer; a system alert where there is no native sheet. */
export function ComputerHelpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLingui();
  const help = useComputerHelpText();
  useEffect(() => {
    if (open) Alert.alert(t`Help`, help, [{ text: t`Close`, onPress: onClose }]);
  }, [open, onClose, t, help]);
  return null;
}
