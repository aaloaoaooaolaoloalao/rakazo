import { useLingui } from "@lingui/react/macro";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { localizedText, useActiveAnnouncements } from "../../lib/announcements/announcements";
import { useMobileTokens } from "../../lib/native/native";
import { refreshRpcQueries, useSave } from "../../lib/query/query";
import { ACCOUNT_SETTINGS } from "../../lib/query/settings-target";
import { NativeSymbol } from "../native/native-symbol";

/** The newest announcement for this account, above the chat list until it is dismissed. */
export function AnnouncementBanner() {
  const { i18n, t } = useLingui();
  const tokens = useMobileTokens();
  const banner = useActiveAnnouncements(true)?.banners[0];
  const dismiss = useSave<string>({
    target: ACCOUNT_SETTINGS,
    save: (id, send) => send("announcements/dismiss", { id }),
    onSaved: () => refreshRpcQueries("announcements/active"),
  });
  if (!banner) return null;
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        { backgroundColor: tokens.glassFill, borderColor: tokens.glassStroke },
      ]}
    >
      <View style={styles.text}>
        <Text style={[styles.title, { color: tokens.foreground }]}>
          {localizedText(banner.title, i18n.locale)}
        </Text>
        <Text style={{ color: tokens.mutedForeground }}>
          {localizedText(banner.body, i18n.locale)}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t`Dismiss`}
        hitSlop={12}
        onPress={() => dismiss.run(banner.id)}
      >
        <NativeSymbol ios="xmark" android="close" size={16} color={tokens.mutedForeground} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: 2 },
  title: { fontWeight: "600" },
});
