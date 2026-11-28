import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { ComputerStatus } from "@rakazo/contracts";
import { useEffect, useState } from "react";
import { Alert, Text } from "react-native";
import { rpc } from "../../lib/api/api";
import { errorText } from "../../lib/api/user-error";
import { useMobileTokens } from "../../lib/native/native";
import { rpcQuery, useSave } from "../../lib/query/query";
import { useScreenQuery } from "../../lib/query/screen-query";
import { SettingsGroup, SettingsRow } from "../settings/settings-group";

/** Each agent's computer: disk, a full reset, and an update the server has already published. */
export function AgentComputers() {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const botsQuery = useScreenQuery(rpcQuery("bots/list"));
  const bots = botsQuery.data ?? [];
  const [status, setStatus] = useState<Record<string, ComputerStatus>>({});
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all(
      bots.map(async (bot) => {
        try {
          return [bot.id, await rpc("computer/status", { botId: bot.id })] as const;
        } catch {
          return null;
        }
      }),
    ).then((listed) => {
      if (!active) return;
      setStatus(Object.fromEntries(listed.filter((row) => row !== null)));
    });
    return () => {
      active = false;
    };
  }, [bots]);

  const act = useSave({
    save: async ({ botId, action }: { botId: string; action: "reset" | "update" }, send) => {
      if (action === "reset") return send("computer/reset", { botId });
      return send("computer/update", { botId });
    },
    onSaved: (saved, input) => {
      if (input.action === "reset" && "state" in saved) {
        setStatus((current) => ({ ...current, [input.botId]: saved }));
      }
      setNote(null);
    },
    onFailed: (err) => setNote(errorText(err, t`Could not update computer`)),
  });

  if (!bots.length) return null;
  return (
    <>
      {note ? <Text style={{ color: tokens.destructive }}>{note}</Text> : null}
      {bots.map((bot) => {
        const computer = status[bot.id];
        if (!computer) return null;
        const pending = act.pending && act.input?.botId === bot.id;
        return (
          <SettingsGroup key={bot.id} label={bot.name}>
            <SettingsRow accessible title={t`Computer`} value={computerState(computer.state, t)} />
            {computer.diskFullPercent === undefined ? null : (
              <SettingsRow
                accessible
                title={t`Computer is ${ph({ percent: computer.diskFullPercent })}% full`}
              />
            )}
            <SettingsRow
              accessibilityRole="button"
              title={t`Check for updates`}
              value={computer.canUpdate ? undefined : t`Up to date`}
              disabled={pending || !computer.canUpdate}
              dimmed={pending}
              onPress={() => {
                if (!computer.canUpdate || pending) return;
                act.run({ botId: bot.id, action: "update" });
              }}
            />
            <SettingsRow
              accessibilityRole="button"
              destructive
              title={pending && act.input?.action === "reset" ? t`Resetting…` : t`Reset computer`}
              disabled={pending}
              dimmed={pending}
              onPress={() =>
                Alert.alert(t`Reset computer`, undefined, [
                  { text: t`Cancel`, style: "cancel" },
                  {
                    text: t`Reset`,
                    style: "destructive",
                    onPress: () => act.run({ botId: bot.id, action: "reset" }),
                  },
                ])
              }
            />
          </SettingsGroup>
        );
      })}
    </>
  );
}

function computerState(
  state: ComputerStatus["state"],
  t: ReturnType<typeof useLingui>["t"],
): string {
  switch (state) {
    case "running":
      return t`Running`;
    case "stopped":
      return t`Stopped`;
    case "booting":
      return t`Starting`;
    case "suspended":
      return t`Asleep`;
    case "error":
      return t`Error`;
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
}
