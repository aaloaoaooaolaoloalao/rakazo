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
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 20 }}>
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
  autoFocus?: boolean;
}) {
  const tokens = useMobileTokens();
  return (
    <TextInput
      accessibilityLabel={label}
      autoFocus={autoFocus}
      autoCapitalize="words"
      autoCorrect={false}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={tokens.mutedForeground}
      style={{
        marginTop: 20,
        minHeight: 52,
        borderRadius: 14,
        paddingHorizontal: 16,
        backgroundColor: tokens.card,
        color: tokens.foreground,
        fontSize: 17,
      }}
    />
  );
}
