import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { UsageSummary } from "@rakazo/contracts";
import { formatTimeUntil } from "@rakazo/core";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SettingsGroup, SettingsRow } from "../../components/settings/settings-group";
import { rpc } from "../../lib/api/api";
import { errorText } from "../../lib/api/user-error";
import { dateLocaleForUi, useUiLocale } from "../../lib/i18n/i18n";
import { useSideInsets } from "../../lib/layout/side-insets";
import { native, useMobileTokens, useThemedStyles } from "../../lib/native/native";

type DayLimit = {
  used: number;
  limit: number | null;
  resetsAt: string;
};

/** Tokens left in today's allowance, and how many runs the account has made. */
export default function UsageScreen() {
  const { t } = useLingui();
  const locale = useUiLocale();
  const tokens = useMobileTokens();
  const sideInsets = useSideInsets();
  const styles = useThemedStyles(createStyles);
  const [day, setDay] = useState<DayLimit | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([rpc("limits/status"), rpc("usage/summary")])
      .then(([limits, summary]) => {
        if (!active) return;
        setDay(limits.day);
        setUsage(summary);
      })
      .catch((err: unknown) => {
        if (active) setError(errorText(err, t`Could not load`));
      });
    return () => {
      active = false;
    };
  }, [t]);

  const count = new Intl.NumberFormat(dateLocaleForUi(locale));
  const remaining = day?.limit == null ? null : Math.max(0, day.limit - day.used);
  const reset = day ? formatTimeUntil(day.resetsAt, dateLocaleForUi(locale)) : null;

  return (
    <SafeAreaView edges={["bottom"]} style={styles.screen}>
      <ScrollView
        style={sideInsets}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        {!day && !error ? (
          <ActivityIndicator color={native.secondaryLabel} accessibilityLabel={t`Loading…`} />
        ) : null}
        {error ? <Text style={{ color: tokens.destructive }}>{error}</Text> : null}
        {day ? (
          <SettingsGroup label={t`Today`}>
            <SettingsRow
              accessible
              title={t`Tokens`}
              value={
                remaining == null || day.limit == null
                  ? count.format(day.used)
                  : t`${ph({ left: count.format(remaining) })} of ${ph({ limit: count.format(day.limit) })} left`
              }
            />
            {reset ? (
              <SettingsRow accessible title={t`Daily`} detail={t`Resets in ${ph({ reset })}`} />
            ) : null}
          </SettingsGroup>
        ) : null}
        {usage ? (
          <SettingsGroup label={t`Runs`}>
            <SettingsRow accessible title={t`Runs`} value={count.format(usage.runs)} />
            <SettingsRow
              accessible
              title={t`Tokens`}
              value={usage.totalTokens == null ? "—" : count.format(usage.totalTokens)}
            />
          </SettingsGroup>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: native.groupedPage },
    content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32, gap: 24 },
  });
}
