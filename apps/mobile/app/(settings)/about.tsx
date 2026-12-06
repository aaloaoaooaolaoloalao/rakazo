import { useLingui } from "@lingui/react/macro";
import { typeScale } from "@rakazo/ui-tokens";
import type { ComponentProps } from "react";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { NativeSymbol } from "../../components/native/native-symbol";
import { SettingsGroup, SettingsRow } from "../../components/settings/settings-group";
import { AppMark } from "../../components/ui/app-mark";
import { useSideInsets } from "../../lib/layout/side-insets";
import { native, useMobileTokens } from "../../lib/native/native";
import { getAppVersionInfo } from "../../lib/platform/app-version";
import { openDocument } from "../../lib/settings/document-links";

const UPSTREAM_REPO = "https://github.com/elie222/rakazo";
const LICENSE = "https://www.apache.org/licenses/LICENSE-2.0";

/** The app and its version, and the credit for the project it is built on, shown on request. */
export default function About() {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const sideInsets = useSideInsets();
  const [credits, setCredits] = useState(false);
  const version = getAppVersionInfo().nativeLabel;
  const glyph = (
    ios: ComponentProps<typeof NativeSymbol>["ios"],
    android: ComponentProps<typeof NativeSymbol>["android"],
  ) => <NativeSymbol ios={ios} android={android} color={tokens.mutedForeground} />;

  return (
    <ScrollView
      style={[styles.screen, sideInsets]}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={styles.header}>
        <AppMark />
        <Text style={styles.name}>SparkAI</Text>
        {version ? <Text style={styles.version}>{version}</Text> : null}
      </View>
      <SettingsGroup
        footer={
          credits
            ? t`Most of SparkAI's code comes from Rakazo, an open source project licensed under the Apache License 2.0.`
            : undefined
        }
      >
        <SettingsRow
          key="credits"
          accessibilityRole="button"
          accessibilityState={{ expanded: credits }}
          chevron={credits ? "down" : "right"}
          leading={glyph("heart", "heart-outline")}
          onPress={() => setCredits((open) => !open)}
          title={t`Credits`}
        />
        {credits ? (
          <SettingsRow
            key="rakazo"
            accessibilityRole="link"
            chevron="right"
            leading={glyph("arrow.up.forward.square", "open-outline")}
            onPress={() => openDocument(UPSTREAM_REPO)}
            title={t`Rakazo on GitHub`}
          />
        ) : null}
        {credits ? (
          <SettingsRow
            key="license"
            accessibilityRole="link"
            chevron="right"
            leading={glyph("checkmark.seal", "ribbon-outline")}
            onPress={() => openDocument(LICENSE)}
            title={t`Apache License 2.0`}
          />
        ) : null}
      </SettingsGroup>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: native.groupedPage },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32, gap: 28 },
  header: { alignItems: "center", gap: 6, paddingTop: 8 },
  name: { ...typeScale.title, color: native.label, marginTop: 6 },
  version: { ...typeScale.caption, color: native.secondaryLabel },
});
