import type { ComponentRef } from "react";
import { useEffect, useRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { hapticSelection } from "../../lib/native/haptics";
import { useMobileTokens } from "../../lib/native/native";
import type { OnboardingIcon } from "../../lib/onboarding/onboarding-icons";
import { NativeSymbol } from "../native/native-symbol";

/**
 * Choices as cards with an icon: a two-column grid for short labels, or full-width rows that
 * can carry a second line, with a check on the selected ones.
 */
export function OnboardingChoices({
  ids,
  label,
  detail,
  icon,
  selected,
  multiple,
  grid = false,
  onToggle,
}: {
  ids: readonly string[];
  label: (id: string) => string;
  detail?: (id: string) => string;
  icon: (id: string) => OnboardingIcon;
  selected: readonly string[];
  multiple: boolean;
  grid?: boolean;
  onToggle: (id: string) => void;
}) {
  const tokens = useMobileTokens();
  return (
    <View
      accessibilityRole={multiple ? undefined : "radiogroup"}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 20 }}
    >
      {ids.map((id) => {
        const on = selected.includes(id);
        const glyph = icon(id);
        const second = detail?.(id);
        return (
          <Pressable
            key={id}
            accessibilityRole={multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: on }}
            accessibilityLabel={second ? `${label(id)}. ${second}` : label(id)}
            onPress={() => {
              hapticSelection();
              onToggle(id);
            }}
            style={({ pressed }) => ({
              flexBasis: grid ? "47%" : "100%",
              flexGrow: 1,
              flexDirection: grid ? "column" : "row",
              alignItems: grid ? "flex-start" : "center",
              gap: grid ? 14 : 12,
              minHeight: grid ? 104 : 60,
              paddingHorizontal: 14,
              paddingVertical: 14,
              borderRadius: 18,
              backgroundColor: tokens.card,
              borderWidth: 2,
              borderColor: on ? tokens.foreground : tokens.border,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: on ? tokens.foreground : tokens.muted,
              }}
            >
              <NativeSymbol
                ios={glyph.ios}
                android={glyph.android as never}
                size={18}
                color={on ? tokens.background : tokens.foreground}
              />
            </View>
            <View style={{ flex: grid ? undefined : 1, gap: 2 }}>
              <Text
                style={{
                  color: tokens.foreground,
                  fontSize: 16,
                  fontWeight: "600",
                  textAlign: "auto",
                }}
              >
                {label(id)}
              </Text>
              {second ? (
                <Text style={{ color: tokens.mutedForeground, fontSize: 14, textAlign: "auto" }}>
                  {second}
                </Text>
              ) : null}
            </View>
            {grid ? null : (
              <NativeSymbol
                ios={on ? "checkmark.circle.fill" : "circle"}
                android={on ? "checkmark-circle" : "ellipse-outline"}
                size={22}
                color={on ? tokens.foreground : tokens.mutedForeground}
              />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function OnboardingField({
  label,
  value,
  placeholder,
  onChangeText,
  autoFocus,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  /** Opens the keyboard once this turns true, so it can wait for an animation to end. */
  autoFocus?: boolean;
}) {
  const tokens = useMobileTokens();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);
  return (
    <TextInput
      ref={input}
      accessibilityLabel={label}
      autoCapitalize="words"
      autoCorrect={false}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={tokens.mutedForeground}
      style={{
        marginTop: 16,
        minHeight: 48,
        borderRadius: 14,
        paddingHorizontal: 16,
        backgroundColor: tokens.card,
        color: tokens.foreground,
        fontSize: 17,
        textAlign: "auto",
      }}
    />
  );
}
