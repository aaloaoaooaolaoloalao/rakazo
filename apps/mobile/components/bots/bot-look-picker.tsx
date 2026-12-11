import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { BotAvatarSet } from "@rakazo/contracts";
import { BOT_COLORS } from "@rakazo/contracts";
import {
  botLookState,
  botLookWithColor,
  botLookWithShape,
  SHIPPED_BOT_AVATAR_SHAPE_KEYS,
} from "@rakazo/core";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { translucentColor } from "../../lib/appearance/color";
import { hapticSelection } from "../../lib/native/haptics";
import { useMobileTokens } from "../../lib/native/native";
import { sparkProductEnabled } from "../../lib/spark/product";
import { BotAvatar } from "./bot-avatar";

/**
 * The shape grid and color row for a bot's look, as on web. With `organicIdentities`, the grid
 * offers the organic body each identity draws (for a bot that has no id yet); without them,
 * "Default" restores the bot's own organic body.
 */
export function BotLookPicker({
  value,
  identity,
  organicIdentities,
  avatarSet,
  disabled = false,
  onChange,
}: {
  value: string;
  identity?: string;
  organicIdentities?: readonly string[];
  avatarSet: BotAvatarSet;
  /** While the look is being saved, so what is shown stays what is saved. */
  disabled?: boolean;
  onChange: (value: string, identity?: string) => void;
}) {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const { photo, shapeIndex: shape, color, defaultLook } = botLookState(value);
  const labeled = !organicIdentities;
  // SparkAI draws every look as a halftone character, and an organic body's character is
  // picked from the bot's id, so those choices would repeat the stored shapes. Each shape once.
  const spark = sparkProductEnabled();

  return (
    <View style={{ gap: 20 }}>
      {avatarSet === "organic" ? (
        <View>
          {labeled ? <Label>{t`Shape`}</Label> : null}
          <View accessibilityRole="radiogroup" style={grid}>
            {spark ? null : organicIdentities ? (
              organicIdentities.map((organic, index) => (
                <Choice
                  disabled={disabled}
                  key={organic}
                  label={t`Shape ${ph({ number: index + 1 })}`}
                  selected={defaultLook && identity === organic}
                  onPress={() => onChange(color, organic)}
                >
                  <BotAvatar color={color} identity={organic} size={40} />
                </Choice>
              ))
            ) : (
              <Choice
                disabled={disabled}
                label={t`Default`}
                selected={defaultLook}
                onPress={() => onChange(color)}
              >
                <BotAvatar color={color} identity={identity} size={40} />
              </Choice>
            )}
            {SHIPPED_BOT_AVATAR_SHAPE_KEYS.map((key, index) => (
              <Choice
                disabled={disabled}
                key={key}
                label={t`Shape ${ph({ number: index + 1 + (spark ? 0 : (organicIdentities?.length ?? 0)) })}`}
                selected={shape === index}
                onPress={() => onChange(botLookWithShape(color, index))}
              >
                <BotAvatar color={botLookWithShape(color, index)} identity={identity} size={40} />
              </Choice>
            ))}
          </View>
        </View>
      ) : null}
      <View>
        {labeled ? <Label>{t`Color`}</Label> : null}
        <View accessibilityRole="radiogroup" style={grid}>
          {BOT_COLORS.map((option, index) => {
            const selected = !photo && color.toLowerCase() === option.toLowerCase();
            return (
              <Pressable
                key={option}
                accessibilityRole="radio"
                accessibilityLabel={t`Color ${ph({ number: index + 1 })}`}
                accessibilityState={{ checked: selected, disabled }}
                disabled={disabled}
                onPress={() => onChange(botLookWithColor(value, option))}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  padding: 3,
                  borderWidth: 2,
                  borderColor: selected ? tokens.foreground : "transparent",
                }}
              >
                <View
                  style={{
                    flex: 1,
                    borderRadius: 20,
                    backgroundColor: option,
                    borderWidth: 1,
                    // A darker rim keeps light swatches (white above all) apart from the sheet.
                    borderColor: spark
                      ? translucentColor(tokens.mutedForeground, 0.4)
                      : tokens.border,
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const grid = {
  flexDirection: "row",
  flexWrap: "wrap",
  justifyContent: "center",
  gap: 10,
} as const;

function Label({ children }: { children: string }) {
  const tokens = useMobileTokens();
  return (
    <Text style={{ color: tokens.mutedForeground, fontSize: 14, marginBottom: 8 }}>{children}</Text>
  );
}

function Choice({
  disabled,
  label,
  selected,
  onPress,
  children,
}: {
  disabled: boolean;
  label: string;
  selected: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const tokens = useMobileTokens();
  // SparkAI draws the halftone characters: a round ring and a press that answers, as in its
  // SwiftUI picker, with a selection tick each time the shape changes.
  const spark = sparkProductEnabled();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={() => {
        if (spark && !selected) hapticSelection();
        onPress();
      }}
      style={({ pressed }) => ({
        padding: 4,
        borderRadius: spark ? 999 : 14,
        borderWidth: 2,
        borderColor: selected ? tokens.foreground : "transparent",
        transform: [{ scale: spark && pressed ? 0.9 : 1 }],
      })}
    >
      {spark ? (
        // A soft gray disc behind each character, so every color (white too) reads on any sheet.
        <View
          style={{
            padding: 4,
            borderRadius: 999,
            backgroundColor: translucentColor(tokens.mutedForeground, 0.14),
          }}
        >
          {children}
        </View>
      ) : (
        children
      )}
    </Pressable>
  );
}
