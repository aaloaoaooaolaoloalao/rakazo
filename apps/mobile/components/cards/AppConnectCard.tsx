import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { MessageBlock } from "@rakazo/contracts";
import {
  appConnectedInput,
  appConnectRequest,
  appConnectState,
  catalogItemKey,
  waitForConnection,
} from "@rakazo/core";
import { fetchFresh } from "@rakazo/core/query";
import { bestEffort } from "@rakazo/logging/best-effort";
import { fontWeight, typeScale } from "@rakazo/ui-tokens";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import type { ViewProps } from "react-native";
import { Text, View } from "react-native";
import { rpc } from "../../lib/api/api";
import { errorText } from "../../lib/api/user-error";
import { appConnectPresentation } from "../../lib/cards/app-connect";
import { followSignInPage } from "../../lib/integrations/connect-in-app";
import { closeConnectionPage, openConnectionPage } from "../../lib/integrations/in-app-browser";
import { native, useMobileTokens } from "../../lib/native/native";
import { queryClient, refreshRpcQueries, rpcQuery } from "../../lib/query/query";
import { useScreenQuery } from "../../lib/query/screen-query";
import { useThreadReadOnly } from "../../lib/thread/thread-read-only";
import { ConnectorIcon } from "../integrations/connector-icon";
import { NativeActionButton } from "../native/native-action-button";

export function AppConnectCard({
  botId,
  threadId,
  messageId,
  block,
  accessibilityActions,
  onAccessibilityAction,
}: {
  botId: string;
  threadId?: string;
  messageId?: string;
  block: Extract<MessageBlock, { kind: "app_connect" }>;
  accessibilityActions?: ViewProps["accessibilityActions"];
  onAccessibilityAction?: ViewProps["onAccessibilityAction"];
}) {
  const { t } = useLingui();
  const readOnly = useThreadReadOnly();
  const tokens = useMobileTokens();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [localStatus, setLocalStatus] = useState<"pending" | "connected" | "dismissed">(
    block.status,
  );
  const [error, setError] = useState<string | null>(null);
  const connectionAttempt = useRef<AbortController | null>(null);
  const connections = useScreenQuery(rpcQuery("connections/list")).data;
  // Connected from the app's sheet, the card reads the account from the updated list.
  const connectedHere = connections?.some(
    (row) =>
      row.status === "connected" &&
      row.provider === block.provider &&
      (!block.connectorId || row.connectorId === block.connectorId),
  );
  const { canAuthorize, status } = appConnectState(
    block,
    connections,
    !block.organizationConnectionId && connectedHere ? "connected" : localStatus,
  );
  const view = appConnectPresentation({ ...block, status }, busy);

  useEffect(() => () => connectionAttempt.current?.abort(), []);

  async function authorize() {
    if (readOnly || !threadId || !canAuthorize) return;
    connectionAttempt.current?.abort();
    const controller = new AbortController();
    connectionAttempt.current = controller;
    setBusy(true);
    setError(null);
    try {
      const request = appConnectRequest(block);
      const started = await rpc(request.procedure, request.input, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const complete = (input: { connectionId: string }) =>
        rpc("connections/complete", input, { signal: controller.signal });
      // Only an organization's connection is reconnected here, in the in-app browser.
      const result = started.authorizationUrl
        ? await followSignInPage(
            { connectionId: started.connectionId, authorizationUrl: started.authorizationUrl },
            {
              complete,
              openBrowser: openConnectionPage,
              closeBrowser: closeConnectionPage,
              signal: controller.signal,
            },
          )
        : await waitForConnection(started.connectionId, complete, {
            signal: controller.signal,
            attempts: 60,
          });
      if (result.status === "connected") {
        // The sidebar shows connected apps; it reads them again now rather than on its next visit,
        // keeping what it shows until the new answer arrives.
        void refreshRpcQueries("connections/list");
        await rpc("onboarding/appConnected", appConnectedInput(botId, threadId, block, messageId));
        if (controller.signal.aborted) return;
        setLocalStatus("connected");
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(errorText(reason, t`Could not authorize this app`));
      }
    } finally {
      if (connectionAttempt.current === controller) {
        connectionAttempt.current = null;
        setBusy(false);
      }
    }
  }

  // A personal app is connected from its own sheet, which lists its accounts and what it does.
  async function openSheet() {
    const app = block.connectorId
      ? catalogItemKey({ connectorId: block.connectorId, slug: block.provider })
      : await fetchFresh(queryClient, rpcQuery("connections/catalog")).then((catalog) => {
          const item = catalog.find((entry) => entry.slug === block.provider);
          return item ? catalogItemKey(item) : null;
        });
    if (app) router.push({ pathname: "/connection", params: { app } });
  }

  return (
    <View
      accessibilityLabel={t`${ph({ name: block.name })} connection`}
      style={{
        width: "100%",
        borderRadius: 18,
        backgroundColor: native.fill,
        paddingHorizontal: 16,
        paddingVertical: 14,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <ConnectorIcon name={block.name} logo={block.logo} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            accessibilityActions={accessibilityActions}
            onAccessibilityAction={onAccessibilityAction}
            style={{ color: tokens.foreground, ...typeScale.cardTitle }}
          >
            {view.title}
          </Text>
          <Text style={{ color: tokens.mutedForeground, ...typeScale.secondary }} numberOfLines={1}>
            {block.organizationConnectionId ? t`Organization` : view.description}
          </Text>
        </View>
        {view.showAuthorize && !readOnly && threadId && canAuthorize ? (
          <NativeActionButton
            label={block.organizationConnectionId && !busy ? t`Reconnect` : view.actionLabel}
            accessibilityLabel={
              block.organizationConnectionId ? t`Reconnect` : t`Connect ${ph({ name: block.name })}`
            }
            fill={false}
            busy={busy}
            style={{ alignSelf: "center" }}
            onPress={() =>
              block.organizationConnectionId
                ? void authorize()
                : void bestEffort("open the app's connection sheet", openSheet())
            }
          />
        ) : view.connected ? (
          <Text
            style={{ color: tokens.success, ...typeScale.secondary, fontWeight: fontWeight.medium }}
          >
            {view.actionLabel}
          </Text>
        ) : block.organizationConnectionId && !canAuthorize ? (
          <Text
            style={{ color: tokens.mutedForeground, ...typeScale.secondary }}
          >{t`Needs sign-in`}</Text>
        ) : null}
      </View>
      {error ? (
        <Text style={{ color: tokens.destructive, ...typeScale.caption }}>{error}</Text>
      ) : null}
    </View>
  );
}
