import { useLingui } from "@lingui/react/macro";
import { useTimeout } from "@rakazo/chat-ui/hooks";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { TextInputInstance } from "react-native";
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassIconButton } from "../components/native/glass-icon-button";
import { NativeSymbol } from "../components/native/native-symbol";
import { SearchResultList } from "../components/search/search-result-list";
import { mobileTokens, resolveMobileAppearance } from "../lib/appearance/appearance";
import { readableGutters } from "../lib/layout/adaptive-layout";
import { native, useThemedStyles } from "../lib/native/native";
import { useOpenSearchRow } from "../lib/search/use-open-search-row";

export default function SearchSheet() {
  const { t } = useLingui();
  const router = useRouter();
  const styles = useThemedStyles(createStyles);
  const tokens = mobileTokens();
  const appearance = resolveMobileAppearance();
  const insets = useSafeAreaInsets();
  const gutters = readableGutters(useWindowDimensions().width, insets);
  const field = useRef<TextInputInstance>(null);
  const [query, setQuery] = useState("");
  // Replace removes the sheet from history while preserving messageId search jumps.
  const { open, cancelOpen, isIdle } = useOpenSearchRow((destination) =>
    router.replace(destination),
  );

  // Native formSheet may finish attaching after TextInput's autoFocus runs.
  useTimeout(() => {
    if (isIdle()) field.current?.focus();
  }, 350);

  // Preserve this container so the native sheet does not stretch the list over the header.
  return (
    <View
      collapsable={false}
      style={[styles.screen, { paddingTop: Platform.OS === "ios" ? 16 : insets.top + 8 }]}
    >
      <View
        style={[styles.top, { marginLeft: 16 + gutters.left, marginRight: 16 + gutters.right }]}
      >
        <GlassIconButton
          testID="search-sheet-close"
          accessibilityLabel={t`Close`}
          ios="xmark"
          android="close"
          size={44}
          color={tokens.foreground}
          fallbackStyle={{ backgroundColor: tokens.muted }}
          onPress={() => {
            cancelOpen();
            router.back();
          }}
        />
        <View style={styles.fieldPill}>
          <NativeSymbol
            ios="magnifyingglass"
            android="search"
            size={17}
            color={tokens.mutedForeground}
          />
          <TextInput
            ref={field}
            testID="search-sheet-field"
            accessibilityLabel={t`Search`}
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={t`Search`}
            placeholderTextColor={tokens.mutedForeground}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            keyboardAppearance={appearance}
            clearButtonMode="while-editing"
            style={styles.field}
          />
          {Platform.OS === "android" && query ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t`Clear`}
              hitSlop={8}
              onPress={() => {
                setQuery("");
                field.current?.focus();
              }}
              style={({ pressed }) => [styles.clear, pressed && styles.pressed]}
            >
              <NativeSymbol
                ios="xmark.circle.fill"
                android="close-circle"
                size={20}
                color={tokens.mutedForeground}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      <SearchResultList query={query} onOpen={(row) => void open(row)} />
    </View>
  );
}

function createStyles() {
  const tokens = mobileTokens();
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: native.page },
    top: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
    fieldPill: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      borderRadius: 22,
      paddingHorizontal: 12,
      backgroundColor: tokens.muted,
    },
    field: {
      flex: 1,
      minHeight: 44,
      paddingVertical: 10,
      color: native.label,
      fontSize: 17,
      writingDirection: "auto",
    },
    pressed: { opacity: 0.55 },
    clear: { minWidth: 32, minHeight: 44, alignItems: "center", justifyContent: "center" },
  });
}
