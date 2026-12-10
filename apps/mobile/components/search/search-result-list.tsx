import { useLingui } from "@lingui/react/macro";
import { botColors, typeScale } from "@rakazo/ui-tokens";
import { useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { mobileTokens } from "../../lib/appearance/appearance";
import { CallKeyboardContext } from "../../lib/calls/call-keyboard-context";
import { useUiLocale } from "../../lib/i18n/i18n";
import { readableGutters } from "../../lib/layout/adaptive-layout";
import { useContentBottomInset } from "../../lib/layout/content-bottom-inset";
import { native, useThemedStyles } from "../../lib/native/native";
import { getSearchInbox, subscribeSearchInbox } from "../../lib/search/search-inbox";
import type { SearchSheetRow } from "../../lib/search/search-sheet";
import { searchSheetRows } from "../../lib/search/search-sheet";
import { useSearch } from "../../lib/search/use-search";
import { BotAvatar } from "../bots/bot-avatar";
import { GroupAvatar } from "../bots/group-avatar";
import { NativeActionButton } from "../native/native-action-button";
import { NativeSymbol } from "../native/native-symbol";

const kindIcons = {
  conversation: { ios: "bubble.left.and.bubble.right", android: "chatbubbles-outline" },
  message: { ios: "bubble.left", android: "chatbubble-outline" },
  file: { ios: "doc", android: "document-outline" },
  link: { ios: "link", android: "link-outline" },
  routine: { ios: "clock.arrow.circlepath", android: "time-outline" },
} as const;

/** The matches for a typed query: chats from the inbox first, then what the server finds. */
export function SearchResultList({
  query,
  onOpen,
}: {
  query: string;
  onOpen: (row: SearchSheetRow) => void;
}) {
  const { t } = useLingui();
  const locale = useUiLocale();
  const styles = useThemedStyles(createStyles);
  const tokens = mobileTokens();
  const insets = useSafeAreaInsets();
  const contentBottomInset = useContentBottomInset();
  const rootAvoidsKeyboard = useContext(CallKeyboardContext);
  const gutters = readableGutters(useWindowDimensions().width, insets);
  const spaces = useSyncExternalStore(subscribeSearchInbox, getSearchInbox);
  const { hits, loading, error, retry } = useSearch(query);
  const rows = useMemo(() => searchSheetRows(spaces, query, hits), [spaces, query, hits, locale]);
  // The search field keeps focus, so tell screen readers once when a typed query finishes with no
  // rows. Keyed to the loading edge: `loading` only falls after a response, so a query typed before
  // its debounce ends (or cleared mid-search) is never announced.
  const searching = useRef(false);
  useEffect(() => {
    if (loading) {
      searching.current = true;
    } else if (searching.current) {
      searching.current = false;
      if (query.trim() && !error && rows.length === 0) {
        AccessibilityInfo.announceForAccessibility(t`No results`);
      }
    }
  }, [loading]);

  return (
    <FlatList
      data={rows}
      keyExtractor={(row) => row.key}
      automaticallyAdjustKeyboardInsets={!rootAvoidsKeyboard}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingLeft: gutters.left,
        paddingRight: gutters.right,
        paddingBottom: contentBottomInset + 16,
      }}
      ListEmptyComponent={
        error ? undefined : (
          <Text style={styles.empty}>{loading ? t`Searching…` : t`No results`}</Text>
        )
      }
      ListFooterComponent={
        error ? (
          <View style={styles.failure}>
            <Text accessibilityRole="alert" style={styles.error}>
              {error}
            </Text>
            <NativeActionButton
              label={t`Try again`}
              prominence="secondary"
              size="compact"
              onPress={retry}
            />
          </View>
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={[item.title, item.label, item.preview].filter(Boolean).join(", ")}
          onPress={() => onOpen(item)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          {item.group ? (
            <GroupAvatar members={item.group.members} size={54} />
          ) : item.bot ? (
            <BotAvatar
              identity={item.bot.id}
              color={item.bot.color || botColors[3]}
              avatarSet={item.bot.avatarSet}
              status={item.bot.status}
            />
          ) : (
            <View style={styles.neutralAvatar}>
              <NativeSymbol {...kindIcons[item.kind]} color={tokens.mutedForeground} size={24} />
            </View>
          )}
          <View style={styles.body}>
            <View style={styles.rowTop}>
              <Text numberOfLines={1} style={styles.name}>
                {item.title}
              </Text>
              <Text style={styles.time}>{item.label}</Text>
            </View>
            {/* Two lines, so the matched words fit after the text before them. */}
            <Text numberOfLines={2} style={styles.preview}>
              {item.preview}
            </Text>
          </View>
        </Pressable>
      )}
    />
  );
}

function createStyles() {
  const tokens = mobileTokens();
  return StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 10,
      gap: 12,
    },
    pressed: { opacity: 0.55 },
    neutralAvatar: {
      width: 54,
      height: 54,
      borderRadius: 27,
      backgroundColor: tokens.muted,
      alignItems: "center",
      justifyContent: "center",
    },
    body: { flex: 1, minWidth: 0, gap: 2 },
    rowTop: { flexDirection: "row", alignItems: "center", gap: 8 },
    // Result rows match the inbox rows.
    name: {
      flex: 1,
      color: native.label,
      ...typeScale.cardTitle,
      writingDirection: "auto",
    },
    time: { color: native.secondaryLabel, ...typeScale.caption },
    preview: {
      color: native.secondaryLabel,
      ...typeScale.secondary,
      writingDirection: "auto",
    },
    empty: { color: native.secondaryLabel, fontSize: 16, paddingHorizontal: 20, paddingTop: 28 },
    failure: { alignItems: "flex-start", gap: 12, paddingHorizontal: 20, paddingTop: 28 },
    error: { color: tokens.destructive, fontSize: 14 },
  });
}
