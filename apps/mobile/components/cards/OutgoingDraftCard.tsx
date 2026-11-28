import { useLingui } from "@lingui/react/macro";
import type { MessageBlock } from "@rakazo/contracts";
import {
  OutgoingDraftValues,
  outgoingDraftAnswer,
  outgoingDraftPresentation,
} from "@rakazo/contracts";
import { typeScale } from "@rakazo/ui-tokens";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { errorText } from "../../lib/api/user-error";
import type { MobileArtifactTarget } from "../../lib/artifacts/artifact-open";
import { native, useMobileTokens } from "../../lib/native/native";
import { useSave } from "../../lib/query/query";
import { useThreadReadOnly } from "../../lib/thread/thread-read-only";
import { NativeActionButton } from "../native/native-action-button";
import { NativeSymbol } from "../native/native-symbol";

export function OutgoingDraftCard({
  block,
  messageId,
  runId,
  target,
  canAnswer,
}: {
  block: Extract<MessageBlock, { kind: "ask" }>;
  messageId: string;
  runId?: string | null;
  target: MobileArtifactTarget;
  canAnswer: boolean;
}) {
  const draft = block.outgoingDraft!;
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const readOnly = useThreadReadOnly();
  const [values, setValues] = useState(draft.values);
  const [sheet, setSheet] = useState(false);
  const answer = useSave({
    save: (input: { runId: string; answer: string }, send) =>
      send("threads/answer", { ...target, messageId, ...input }),
  });
  const { status, shown, isEmail } = outgoingDraftPresentation(
    block,
    draft.values,
    values,
    canAnswer && Boolean(runId) && !readOnly,
    !answer.pending && !answer.error ? answer.input?.answer : undefined,
  );
  const open = status === "pending";
  const toLabel = t`To`;
  const caption = [typeScale.caption, { color: tokens.mutedForeground }];
  const body = [typeScale.body, { color: tokens.foreground }];
  const subjectStyle = [typeScale.headline, { color: tokens.foreground }];
  const editable = Boolean(open && !answer.pending);
  const statusLabel =
    status === "expired"
      ? t`Expired`
      : status === "discarded"
        ? t`Discarded`
        : status === "approved"
          ? t`Approved`
          : t`No longer active`;
  const summary =
    shown.kind === "email" && shown.subject.trim() ? shown.subject : shown.body.trim();

  if (!open) {
    return (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t`${draft.source} draft`}, ${statusLabel}`}
          onPress={() => setSheet(true)}
          style={[styles.compact, { backgroundColor: tokens.card, borderColor: tokens.border }]}
        >
          <NativeSymbol
            ios={isEmail ? "envelope" : "bubble.left"}
            android={isEmail ? "mail-outline" : "chatbubble-outline"}
            size={16}
            color={tokens.mutedForeground}
          />
          <View style={styles.compactText}>
            <Text numberOfLines={1} style={body}>
              {summary}
            </Text>
            <Text numberOfLines={1} style={caption}>
              {statusLabel}
            </Text>
          </View>
        </Pressable>
        <Modal
          visible={sheet}
          animationType="slide"
          presentationStyle="formSheet"
          allowSwipeDismissal
          onRequestClose={() => setSheet(false)}
        >
          <ScrollView
            style={{ backgroundColor: tokens.background }}
            contentContainerStyle={styles.sheet}
          >
            <Text style={caption}>{t`${draft.source} draft`}</Text>
            {shown.kind === "email" && shown.subject ? (
              <Text style={subjectStyle}>{shown.subject}</Text>
            ) : null}
            <Text style={body}>{`${toLabel} ${shown.to}`}</Text>
            <Text style={body}>{shown.body}</Text>
            <Text style={caption}>{statusLabel}</Text>
          </ScrollView>
        </Modal>
      </>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.border }]}>
      <View style={styles.content}>
        <View style={styles.header}>
          <NativeSymbol
            ios={isEmail ? "envelope" : "bubble.left"}
            android={isEmail ? "mail-outline" : "chatbubble-outline"}
            size={16}
            color={tokens.mutedForeground}
          />
          <Text style={caption}>{t`${draft.source} draft`}</Text>
        </View>
        {open && block.detail ? (
          <Text
            style={[styles.warning, { borderStartColor: tokens.warning, color: tokens.foreground }]}
          >
            {block.detail}
          </Text>
        ) : null}
        {shown.kind === "email" ? (
          open && values.kind === "email" ? (
            <TextInput
              accessibilityLabel={t`Subject`}
              placeholder={t`Subject`}
              placeholderTextColor={tokens.mutedForeground}
              value={values.subject}
              onChangeText={(subject) => setValues({ ...values, subject })}
              style={[styles.input, styles.field, ...subjectStyle]}
              editable={editable}
            />
          ) : shown.subject ? (
            <Text style={subjectStyle}>{shown.subject}</Text>
          ) : null
        ) : null}
        <View style={[styles.recipient, { borderBottomColor: tokens.border }]}>
          <Text style={[caption, styles.toLabel]}>{toLabel}</Text>
          {open ? (
            <TextInput
              accessibilityLabel={toLabel}
              keyboardType={isEmail ? "email-address" : "default"}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              value={values.to}
              onChangeText={(to) => setValues({ ...values, to })}
              style={[styles.input, styles.recipientValue, ...body]}
              editable={editable}
            />
          ) : (
            <Text style={[styles.recipientValue, ...body]}>{shown.to}</Text>
          )}
        </View>
        {open ? (
          <TextInput
            accessibilityLabel={t`Message`}
            placeholder={t`Message`}
            placeholderTextColor={tokens.mutedForeground}
            value={values.body}
            onChangeText={(body) => setValues({ ...values, body })}
            style={[styles.input, styles.field, styles.message, ...body]}
            editable={editable}
            multiline
          />
        ) : (
          <Text style={body}>{shown.body}</Text>
        )}
      </View>
      <View
        style={[styles.footer, { backgroundColor: native.fill, borderTopColor: tokens.border }]}
      >
        {open && runId ? (
          <>
            <NativeActionButton
              label={t`Discard`}
              prominence="secondary"
              fill
              style={styles.action}
              disabled={answer.pending}
              onPress={() => answer.run({ runId, answer: "deny" })}
            />
            <NativeActionButton
              label={t`Send`}
              fill
              style={styles.action}
              busy={answer.pending && answer.input?.answer !== "deny"}
              disabled={answer.pending || !OutgoingDraftValues.safeParse(values).success}
              onPress={() => answer.run({ runId, answer: outgoingDraftAnswer(values) })}
            />
          </>
        ) : null}
      </View>
      {answer.error ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: tokens.destructive }]}>
          {errorText(answer.error, t`Couldn’t submit the draft`)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 576,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  warning: { ...typeScale.secondary, borderStartWidth: 2, paddingStart: 10 },
  input: { padding: 0 },
  field: { width: "100%" },
  recipient: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toLabel: { flexShrink: 0 },
  recipientValue: { flex: 1, minWidth: 0 },
  message: { minHeight: 72, textAlignVertical: "top" },
  footer: {
    flexDirection: "row",
    alignItems: "stretch",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  action: { flex: 1 },
  compact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    width: "100%",
    maxWidth: 576,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  compactText: { flex: 1, minWidth: 0, gap: 2 },
  sheet: { padding: 20, gap: 12 },
  error: { paddingHorizontal: 16, paddingBottom: 12 },
});
