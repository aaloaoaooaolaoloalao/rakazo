import { BottomSheet, Host, Text, VStack } from "@expo/ui/swift-ui";
import { font, padding } from "@expo/ui/swift-ui/modifiers";
import { useLingui } from "@lingui/react/macro";
import { useComputerHelpText } from "./computer-help-text";

/** How to work the full-screen computer, in a sheet that rises from the bottom. */
export function ComputerHelpSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLingui();
  const help = useComputerHelpText();
  return (
    <Host matchContents colorScheme="dark">
      <BottomSheet
        isPresented={open}
        onIsPresentedChange={(next) => !next && onClose()}
        fitToContents
      >
        <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 24 })]}>
          <Text modifiers={[font({ textStyle: "headline" })]}>{t`Help`}</Text>
          <Text>{help}</Text>
        </VStack>
      </BottomSheet>
    </Host>
  );
}
