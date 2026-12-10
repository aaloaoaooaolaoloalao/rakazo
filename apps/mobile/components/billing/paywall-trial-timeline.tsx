import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { formatBillingDate } from "@rakazo/i18n/billing";
import { typeScale } from "@rakazo/ui-tokens";
import { Platform, StyleSheet, Text, View } from "react-native";
import { translucentColor } from "../../lib/appearance/color";
import { useDateLocale } from "../../lib/i18n/i18n";
import { useMobileTokens } from "../../lib/native/native";
import { NativeSymbol } from "../native/native-symbol";
import type { SymbolName } from "./paywall-parts";
import { PAYWALL_ACCENT } from "./paywall-parts";

const DAY_MS = 24 * 60 * 60 * 1000;

type Step = { when: string; title: string; detail: string; ios: string; android: SymbolName };

/** What happens during the free trial, so the first charge is never a surprise. */
export function PaywallTrialTimeline({ days, price }: { days: number; price: string }) {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const locale = useDateLocale();
  const chargeDate = formatBillingDate(new Date(Date.now() + days * DAY_MS).toISOString(), locale);
  const steps: Step[] = [
    {
      when: t`Today`,
      title: t`Full access, free`,
      detail: t`Every feature is unlocked.`,
      ios: "lock.open.fill",
      android: "lock-open",
    },
    {
      when: t`Anytime`,
      title: t`Cancel anytime`,
      detail:
        Platform.OS === "ios"
          ? t`From your Apple ID subscriptions. You won't be charged.`
          : t`From your Google Play subscriptions. You won't be charged.`,
      ios: "hand.tap.fill",
      android: "hand-left",
    },
    {
      when: chargeDate,
      title: t`Your plan begins`,
      detail: t`${ph({ price })} / month after the trial.`,
      ios: "star.fill",
      android: "star",
    },
  ];
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <View key={step.title} style={styles.step}>
            <View style={styles.rail}>
              <View
                style={[
                  styles.node,
                  {
                    backgroundColor:
                      index === 0 ? PAYWALL_ACCENT : translucentColor(PAYWALL_ACCENT, 0.16),
                  },
                ]}
              >
                <NativeSymbol
                  ios={step.ios}
                  android={step.android}
                  size={14}
                  color={index === 0 ? tokens.background : PAYWALL_ACCENT}
                />
              </View>
              {last ? null : (
                <View
                  style={[styles.line, { backgroundColor: translucentColor(PAYWALL_ACCENT, 0.28) }]}
                />
              )}
            </View>
            <View style={[styles.stepText, !last && styles.stepGap]}>
              <Text style={[styles.when, { color: PAYWALL_ACCENT }]}>{step.when}</Text>
              <Text style={[styles.stepTitle, { color: tokens.foreground }]}>{step.title}</Text>
              <Text style={[styles.detail, { color: tokens.mutedForeground }]}>{step.detail}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  steps: {},
  step: { flexDirection: "row", gap: 14 },
  rail: { alignItems: "center", width: 30 },
  node: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  line: { width: 2, flex: 1, borderRadius: 1, marginVertical: 4 },
  stepText: { flex: 1, gap: 2, paddingTop: 1 },
  stepGap: { paddingBottom: 22 },
  when: { ...typeScale.footnote, fontWeight: "700", letterSpacing: 0.3 },
  stepTitle: { ...typeScale.cardTitle, fontWeight: "600" },
  detail: { ...typeScale.caption },
});
