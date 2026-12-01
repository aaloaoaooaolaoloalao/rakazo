import { useLingui } from "@lingui/react/macro";
import { bestEffort } from "@rakazo/logging/best-effort";
import { useEffect, useRef, useState } from "react";
import { Modal, StyleSheet, Text, TextInput, View } from "react-native";
import { localizedText, useActiveAnnouncements } from "../../lib/announcements/announcements";
import { subscribeAccountRestricted } from "../../lib/api/api";
import { errorText } from "../../lib/api/user-error";
import { signOut } from "../../lib/auth/api-auth";
import { useMobileTokens } from "../../lib/native/native";
import { queryClient, refreshRpcQueries, useSave } from "../../lib/query/query";
import { ACCOUNT_SETTINGS } from "../../lib/query/settings-target";
import { NativeActionButton } from "../native/native-action-button";

/** Covers the app while the account is restricted, with the reason and one appeal. */
export function RestrictionGate({ enabled }: { enabled: boolean }) {
  const { i18n, t } = useLingui();
  const tokens = useMobileTokens();
  const restriction = useActiveAnnouncements(enabled)?.restriction;
  const [appealing, setAppealing] = useState(false);
  const [text, setText] = useState("");
  // The screens under the block failed their reads, so a lifted block has them read again.
  const wasRestricted = useRef(false);
  useEffect(() => {
    if (wasRestricted.current && !restriction) void queryClient.invalidateQueries();
    wasRestricted.current = Boolean(restriction);
  }, [restriction]);
  // A refused request is how the app learns of a block before the stream says so.
  useEffect(
    () => subscribeAccountRestricted(() => void refreshRpcQueries("announcements/active")),
    [],
  );
  const appeal = useSave<string>({
    target: ACCOUNT_SETTINGS,
    save: (appealText, send) => send("announcements/appeal", { text: appealText }),
    onSaved: () => refreshRpcQueries("announcements/active"),
  });
  if (!restriction) return null;
  return (
    <Modal visible presentationStyle="fullScreen" onRequestClose={() => {}}>
      <View
        style={[styles.screen, { backgroundColor: tokens.background }]}
        accessibilityViewIsModal
      >
        <Text accessibilityRole="header" style={[styles.title, { color: tokens.foreground }]}>
          {t`Account restricted`}
        </Text>
        <Text style={[styles.reason, { color: tokens.mutedForeground }]}>
          {localizedText(restriction.reason, i18n.locale)}
        </Text>
        {restriction.appealed ? (
          <Text style={{ color: tokens.mutedForeground }}>{t`Appeal sent`}</Text>
        ) : appealing ? (
          <View style={styles.form}>
            <TextInput
              multiline
              value={text}
              onChangeText={setText}
              accessibilityLabel={t`Appeal`}
              style={[styles.input, { color: tokens.foreground, borderColor: tokens.glassStroke }]}
            />
            {appeal.error ? (
              <Text accessibilityRole="alert" style={{ color: tokens.destructive }}>
                {errorText(appeal.error, t`Something went wrong. Try again.`)}
              </Text>
            ) : null}
            <NativeActionButton
              label={t`Send`}
              disabled={!text.trim()}
              busy={appeal.pending}
              onPress={() => appeal.run(text.trim())}
            />
          </View>
        ) : (
          <NativeActionButton label={t`Appeal`} fill={false} onPress={() => setAppealing(true)} />
        )}
        <NativeActionButton
          label={t`Sign out`}
          fill={false}
          prominence="quiet"
          onPress={() => void bestEffort("sign out from the restriction screen", signOut())}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20, padding: 32 },
  title: { fontSize: 24, fontWeight: "600", textAlign: "center" },
  reason: { textAlign: "center" },
  form: { alignSelf: "stretch", gap: 12 },
  input: { minHeight: 96, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 12 },
});
