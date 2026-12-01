import { BOT_COLORS } from "@rakazo/contracts";
import type { ComponentRef } from "react";
import { useEffect, useRef } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useMobileTokens } from "../../lib/native/native";

export function OnboardingChoices({
  ids,
  label,
  selected,
  multiple,
  onToggle,
}: {
  ids: readonly string[];
  label: (id: string) => string;
  selected: readonly string[];
  multiple: boolean;
  onToggle: (id: string) => void;
}) {
  const tokens = useMobileTokens();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
      {ids.map((id) => {
        const on = selected.includes(id);
        return (
          <Pressable
            key={id}
            accessibilityRole={multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: on, selected: on }}
            accessibilityLabel={label(id)}
            onPress={() => onToggle(id)}
            style={{
              borderRadius: 20,
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: on ? tokens.primary : tokens.card,
              borderWidth: 1,
              borderColor: on ? tokens.primary : tokens.border,
            }}
          >
            <Text
              style={{ color: on ? tokens.primaryForeground : tokens.foreground, fontSize: 16 }}
            >
              {label(id)}
            </Text>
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

export function OnboardingColors({
  label,
  color,
  onChange,
}: {
  label: (index: number) => string;
  color: string;
  onChange: (color: string) => void;
}) {
  const tokens = useMobileTokens();
  return (
    <View
      accessibilityRole="radiogroup"
      style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 }}
    >
      {BOT_COLORS.map((option, index) => {
        const selected = color.toLowerCase() === option.toLowerCase();
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={label(index)}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              padding: 3,
              borderWidth: 2,
              borderColor: selected ? tokens.foreground : "transparent",
            }}
          >
            <View
              style={{
                flex: 1,
                borderRadius: 18,
                backgroundColor: option,
                borderWidth: 1,
                borderColor: tokens.border,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
