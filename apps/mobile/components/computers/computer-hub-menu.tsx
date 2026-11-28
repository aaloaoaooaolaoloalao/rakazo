import { MenuView } from "@expo/ui/community/menu";
import { View } from "react-native";
import { useResolvedAppearance } from "../../lib/native/native";
import type { ScreenHeaderMenuProps } from "../../lib/navigation/screen-header";
import { NativeSymbol } from "../native/native-symbol";

/** The computer page's More menu where the header has no native menu items. */
export function ComputerHubMenu({ label, items, onSelect }: ScreenHeaderMenuProps) {
  const scheme = useResolvedAppearance();
  return (
    <MenuView
      colorScheme={scheme}
      title={label}
      actions={items.map((item) => ({ id: item.id, title: item.label }))}
      onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}
    >
      {/* A plain view: on Android the menu opens from its own Pressable. */}
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
      >
        <NativeSymbol ios="ellipsis" android="ellipsis-horizontal" size={20} />
      </View>
    </MenuView>
  );
}
