import { ph, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { SPARK_PRODUCT_ORIGIN } from "@rakazo/core";
import { typeScale } from "@rakazo/ui-tokens";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { errorText } from "../../lib/api/user-error";
import { setPaywallShown } from "../../lib/billing/billing";
import type { StoreOffer, StoreSubscription } from "../../lib/billing/store-offer";
import { freeTrialDays } from "../../lib/billing/store-offer";
import {
  buyStoreSubscription,
  loadStoreOffer,
  loadStoreSubscription,
  restoreStoreSubscription,
} from "../../lib/billing/store-purchases";
import { FORM_COLUMN_WIDTH } from "../../lib/layout/adaptive-layout";
import { useContentBottomInset } from "../../lib/layout/content-bottom-inset";
import { useMobileTokens } from "../../lib/native/native";
import { useSave } from "../../lib/query/query";
import { useScreenQuery } from "../../lib/query/screen-query";
import { GlassIconButton } from "../native/glass-icon-button";
import { NativeActionButton } from "../native/native-action-button";
import { NativeSymbol } from "../native/native-symbol";
import { LegalLink, PaywallAgent, PaywallFeatures } from "./paywall-parts";

const TERMS_URL = `${SPARK_PRODUCT_ORIGIN}/he/terms`;
const PRIVACY_URL = `${SPARK_PRODUCT_ORIGIN}/he/privacy`;

const storeRead = {
  queryKey: ["store-subscription", "paywall"],
  queryFn: async () => {
    const [offer, subscription] = await Promise.all([loadStoreOffer(), loadStoreSubscription()]);
    return { offer, subscription };
  },
  gcTime: 0,
};

/**
 * The subscription bought through the app store. Price and trial come from the store. Buying only
 * tells the server through the store's webhook: the server alone decides whether bots run.
 * `preview` (development only) shows the offer to a member who already subscribes: it ignores
 * the active subscription, shows the store's trial and cannot buy.
 */
export function StorePaywall({ preview = false }: { preview?: boolean }) {
  const { t } = useLingui();
  const tokens = useMobileTokens();
  const insets = useSafeAreaInsets();
  const contentBottomInset = useContentBottomInset();
  const router = useRouter();
  const [started, setStarted] = useState<StoreSubscription | null>(null);

  useEffect(() => {
    setPaywallShown(true);
    return () => setPaywallShown(false);
  }, []);

  const query = useScreenQuery(storeRead);
  const offer = query.data?.offer ?? null;
  const subscription = query.data?.subscription ?? null;
  const loadFailed = (Boolean(query.error) || (query.data && !offer)) && !query.isFetching;

  const buy = useSave({
    save: (input: StoreOffer) => buyStoreSubscription(input),
    onSaved: (result) => {
      if (result === "cancelled") return;
      if (result?.active) setStarted(result);
      else Alert.alert(t`Something went wrong. Try again.`);
    },
    onFailed: (error) => Alert.alert(errorText(error)),
  });
  const restore = useSave({
    save: () => restoreStoreSubscription(),
    onSaved: (result) => {
      if (result?.active) setStarted(result);
      else Alert.alert(t`No subscription to restore`);
    },
    onFailed: (error) => Alert.alert(errorText(error)),
  });
  const busy = buy.pending || restore.pending;

  const close = (
    <GlassIconButton
      accessibilityLabel={t`Close`}
      ios="xmark"
      android="close"
      onPress={() => router.back()}
    />
  );

  if (started) {
    return (
      <View
        style={[
          styles.screen,
          { backgroundColor: tokens.background, paddingBottom: contentBottomInset + 16 },
        ]}
      >
        <View style={styles.done}>
          <PaywallAgent size={120} />
          <Text accessibilityRole="header" style={[styles.title, { color: tokens.foreground }]}>
            {started.trial ? t`Your free trial has started` : t`You're all set`}
          </Text>
        </View>
        <View style={styles.footer}>
          <NativeActionButton label={t`Start using SparkAI`} onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  if (!offer) {
    return (
      <View style={[styles.screen, { backgroundColor: tokens.background }]}>
        <View style={[styles.topBar, { paddingTop: insets.top, height: insets.top + 52 }]}>
          <View />
          {close}
        </View>
        <View style={[styles.screen, styles.center]}>
          {loadFailed ? (
            <View style={styles.failed}>
              <Text style={[styles.lead, { color: tokens.mutedForeground }]}>
                {t`Could not load billing`}
              </Text>
              <NativeActionButton
                label={t`Try again`}
                prominence="secondary"
                onPress={() => void query.refetch()}
              />
            </View>
          ) : (
            <ActivityIndicator color={tokens.mutedForeground} accessibilityLabel={t`Loading…`} />
          )}
        </View>
      </View>
    );
  }

  // The store already has a subscription the server has not heard of yet, so buying again would
  // only fail. Restoring sends it to the server again.
  const pendingOnServer = !preview && Boolean(subscription?.active);
  // A member who already used the trial is not offered it; the preview shows it anyway.
  const trialDays = preview
    ? (offer.trialDays ?? freeTrialDays(offer.pkg.product.introPrice))
    : offer.trialDays;
  const terms = trialDays
    ? t`${ph({ days: trialDays })} days free, then ${ph({ price: offer.price })} / month. Cancel anytime.`
    : t`${ph({ price: offer.price })} / month. Cancel anytime.`;

  return (
    <View style={[styles.screen, { backgroundColor: tokens.background }]}>
      <View style={[styles.topBar, { paddingTop: insets.top, height: insets.top + 52 }]}>
        {pendingOnServer ? (
          <View />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            hitSlop={10}
            onPress={() => restore.run()}
          >
            {restore.pending ? (
              <ActivityIndicator color={tokens.mutedForeground} />
            ) : (
              <Text style={[styles.restore, { color: tokens.mutedForeground }]}>
                {t`Restore purchases`}
              </Text>
            )}
          </Pressable>
        )}
        {close}
      </View>
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="never">
        <View style={styles.hero}>
          <PaywallAgent />
          {pendingOnServer ? (
            <Text style={[styles.lead, { color: tokens.mutedForeground }]}>
              {t`Your subscription is active. It can take a minute to reach your account.`}
            </Text>
          ) : (
            <View style={styles.priceBlock}>
              <Text accessibilityRole="header" style={[styles.price, { color: tokens.foreground }]}>
                {offer.price}
              </Text>
              <Text style={[styles.period, { color: tokens.mutedForeground }]}>{t`per month`}</Text>
            </View>
          )}
        </View>
        <View style={[styles.plan, { backgroundColor: tokens.card, borderColor: tokens.primary }]}>
          <View style={styles.planHeader}>
            <View style={styles.planName}>
              <Text style={[styles.planTitle, { color: tokens.foreground }]}>{t`Monthly`}</Text>
              {trialDays ? (
                <Text style={[styles.planTrial, { color: tokens.mutedForeground }]}>
                  {t`${plural(trialDays, { one: "# day free", other: "# days free" })}`}
                </Text>
              ) : null}
            </View>
            <View style={[styles.check, { backgroundColor: tokens.primary }]}>
              <NativeSymbol
                ios="checkmark"
                android="checkmark"
                size={14}
                color={tokens.primaryForeground}
              />
            </View>
          </View>
          <View style={[styles.divider, { backgroundColor: tokens.border }]} />
          <PaywallFeatures />
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: contentBottomInset + 8 }]}>
        {pendingOnServer ? (
          <NativeActionButton
            label={t`Restore purchases`}
            busy={restore.pending}
            disabled={busy}
            onPress={() => restore.run()}
          />
        ) : (
          <>
            <NativeActionButton
              label={trialDays ? t`Start free trial` : t`Subscribe`}
              busy={buy.pending}
              disabled={busy || preview}
              onPress={() => buy.run(offer)}
            />
            <Text style={[styles.terms, { color: tokens.mutedForeground }]}>{terms}</Text>
          </>
        )}
        <View style={styles.legal}>
          <LegalLink label={t`Terms`} url={TERMS_URL} />
          <LegalLink label={t`Privacy`} url={PRIVACY_URL} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  restore: { ...typeScale.secondary },
  content: {
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 4,
    paddingBottom: 24,
    gap: 24,
  },
  hero: { alignItems: "center", gap: 12 },
  priceBlock: { alignItems: "center", gap: 2 },
  price: { fontSize: 44, lineHeight: 52, fontWeight: "700", textAlign: "center" },
  period: { ...typeScale.secondary, textAlign: "center" },
  title: { ...typeScale.title, fontSize: 28, lineHeight: 34, textAlign: "center" },
  lead: { ...typeScale.body, textAlign: "center" },
  plan: { borderWidth: 2, borderRadius: 20, padding: 18, gap: 16 },
  planHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  planName: { flex: 1, gap: 2 },
  planTitle: { ...typeScale.headline },
  planTrial: { ...typeScale.secondary },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: { height: StyleSheet.hairlineWidth },
  footer: {
    gap: 10,
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  terms: { ...typeScale.footnote, textAlign: "center" },
  legal: { flexDirection: "row", justifyContent: "center", gap: 24 },
  failed: { alignItems: "center", gap: 14, paddingHorizontal: 32 },
  done: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, paddingHorizontal: 32 },
});
