import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { UsageBreakdownPoint } from "@rakazo/contracts";
import { typeScale } from "@rakazo/ui-tokens";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SettingsGroup, SettingsRow } from "../../components/settings/settings-group";
import { errorText } from "../../lib/api/user-error";
import { mobileTokens } from "../../lib/appearance/appearance";
import { dateLocaleForUi, useUiLocale } from "../../lib/i18n/i18n";
import { useTimeUntil } from "../../lib/i18n/time-until";
import { useSideInsets } from "../../lib/layout/side-insets";
import { native, useMobileTokens, useThemedStyles } from "../../lib/native/native";
import { accountRpcQuery } from "../../lib/query/query";
import { useScreenQuery } from "../../lib/query/screen-query";

type Allowance = { used: number; limit: number | null; resetsAt: string };

const CHART_HEIGHT = 96;

type TokenCounts = {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens?: number | null;
};

/** Some providers report no total, so count input and output, as the daily allowance does. */
function tokensOf({ inputTokens, outputTokens, totalTokens }: TokenCounts) {
  if (totalTokens != null) return totalTokens;
  if (inputTokens == null && outputTokens == null) return null;
  return (inputTokens ?? 0) + (outputTokens ?? 0);
}

/** What is left of the token allowance, the last week day by day, and the account's totals. */
export default function UsageScreen() {
  const { t } = useLingui();
  const locale = dateLocaleForUi(useUiLocale());
  const tokens = useMobileTokens();
  const sideInsets = useSideInsets();
  const styles = useThemedStyles(createStyles);
  const limits = useScreenQuery(accountRpcQuery("limits/status"));
  const summary = useScreenQuery(accountRpcQuery("usage/summary"));
  const week = useScreenQuery(accountRpcQuery("usage/breakdown", { range: "7d" }));

  const count = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const error = limits.error ?? summary.error;
  const loading = !limits.data && !summary.data && !error;
  const allTimeTokens = summary.data ? tokensOf(summary.data) : null;

  return (
    <SafeAreaView edges={["bottom"]} style={styles.screen}>
      <ScrollView
        style={sideInsets}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        {loading ? (
          <ActivityIndicator color={native.secondaryLabel} accessibilityLabel={t`Loading…`} />
        ) : null}
        {error ? (
          <Text style={{ color: tokens.destructive }}>{errorText(error, t`Could not load`)}</Text>
        ) : null}

        {limits.data ? (
          <View style={styles.card}>
            <AllowanceMeter allowance={limits.data.day} title={t`Left today`} big format={count} />
            {limits.data.month.limit != null ? (
              <>
                <View style={styles.divider} />
                <AllowanceMeter
                  allowance={limits.data.month}
                  title={t`Left this month`}
                  format={count}
                />
              </>
            ) : null}
          </View>
        ) : null}

        {week.data?.overTime.length ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>{t`Last 7 days`}</Text>
            <Text style={styles.cardValue}>
              {t`${ph({ tokens: count.format(tokensOf(week.data.totals) ?? 0) })} tokens`}
            </Text>
            <DayBars points={week.data.overTime} locale={locale} compact={compact} />
          </View>
        ) : null}

        {summary.data ? (
          <SettingsGroup label={t`All time`}>
            <SettingsRow accessible title={t`Runs`} value={count.format(summary.data.runs)} />
            <SettingsRow
              accessible
              title={t`Tokens`}
              value={allTimeTokens == null ? "—" : count.format(allTimeTokens)}
            />
          </SettingsGroup>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function AllowanceMeter({
  allowance,
  title,
  big = false,
  format,
}: {
  allowance: Allowance;
  title: string;
  big?: boolean;
  format: Intl.NumberFormat;
}) {
  const { t } = useLingui();
  const timeUntil = useTimeUntil();
  const styles = useThemedStyles(createStyles);
  const { used, limit } = allowance;
  const left = limit == null ? null : Math.max(0, limit - used);
  const share = limit ? Math.min(1, used / limit) : 0;
  const reset = timeUntil(allowance.resetsAt);
  const value = left == null ? format.format(used) : format.format(left);
  const of = limit == null ? t`used` : t`of ${ph({ limit: format.format(limit) })}`;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={title}
      accessibilityValue={
        limit == null ? { text: value } : { min: 0, max: limit, now: Math.min(used, limit) }
      }
      style={styles.meter}
    >
      <Text style={styles.cardLabel}>{title}</Text>
      <View style={styles.amount}>
        <Text style={big ? styles.bigNumber : styles.cardValue}>{value}</Text>
        <Text style={styles.of}>{of}</Text>
      </View>
      {limit != null ? (
        <View style={big ? styles.track : styles.thinTrack}>
          <View
            style={[
              styles.fill,
              { width: `${share * 100}%` },
              share >= 0.9 ? styles.fillLow : null,
            ]}
          />
        </View>
      ) : null}
      {reset ? <Text style={styles.reset}>{t`Resets in ${ph({ reset })}`}</Text> : null}
    </View>
  );
}

function DayBars({
  points,
  locale,
  compact,
}: {
  points: UsageBreakdownPoint[];
  locale: string;
  compact: Intl.NumberFormat;
}) {
  const styles = useThemedStyles(createStyles);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" });
  const longDay = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  const highest = Math.max(1, ...points.map((point) => tokensOf(point) ?? 0));
  const last = points.length - 1;

  return (
    <View style={styles.bars}>
      {points.map((point, index) => {
        const day = new Date(`${point.date}T00:00:00Z`);
        const tokens = tokensOf(point) ?? 0;
        // An empty day keeps a sliver, so the week still reads as seven days.
        const height = Math.max(3, (tokens / highest) * CHART_HEIGHT);
        return (
          <View
            key={point.date}
            accessible
            accessibilityLabel={`${longDay.format(day)}: ${compact.format(tokens)}`}
            style={styles.barColumn}
          >
            <View style={styles.barSlot}>
              <View style={[styles.bar, { height }, index === last ? styles.barToday : null]} />
            </View>
            <Text style={[styles.barDay, index === last ? styles.barDayToday : null]}>
              {weekday.format(day)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function createStyles() {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: native.groupedPage },
    content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32, gap: 20 },
    card: {
      borderRadius: 16,
      borderCurve: "continuous",
      backgroundColor: native.groupedCell,
      padding: 20,
      gap: 6,
    },
    divider: {
      height: StyleSheet.hairlineWidth * 2,
      backgroundColor: native.separator,
      marginVertical: 14,
    },
    meter: { gap: 6 },
    cardLabel: { ...typeScale.caption, color: native.secondaryLabel },
    cardValue: { ...typeScale.headline, color: native.label, fontVariant: ["tabular-nums"] },
    amount: { flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" },
    bigNumber: {
      fontSize: 40,
      lineHeight: 46,
      fontWeight: "700",
      color: native.label,
      fontVariant: ["tabular-nums"],
    },
    of: { ...typeScale.secondary, color: native.secondaryLabel },
    track: {
      height: 10,
      borderRadius: 5,
      backgroundColor: native.fill,
      overflow: "hidden",
      flexDirection: "row",
      marginTop: 8,
    },
    thinTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: native.fill,
      overflow: "hidden",
      flexDirection: "row",
      marginTop: 6,
    },
    fill: { height: "100%", borderRadius: 5, backgroundColor: native.label },
    fillLow: { backgroundColor: mobileTokens().warning },
    reset: { ...typeScale.footnote, color: native.secondaryLabel, marginTop: 4 },
    bars: { flexDirection: "row", gap: 8, marginTop: 14 },
    barColumn: { flex: 1, alignItems: "center", gap: 6 },
    barSlot: { height: CHART_HEIGHT, width: "100%", justifyContent: "flex-end" },
    bar: { width: "100%", borderRadius: 6, backgroundColor: native.systemTertiaryLabel },
    barToday: { backgroundColor: native.label },
    barDay: { ...typeScale.footnote, color: native.secondaryLabel },
    barDayToday: { color: native.label, fontWeight: "600" },
  });
}
