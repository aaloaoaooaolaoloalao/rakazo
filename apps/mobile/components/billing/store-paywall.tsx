import { ph } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { SPARK_PRODUCT_ORIGIN } from "@rakazo/core";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { errorText } from "../../lib/api/user-error";
import { setPaywallShown } from "../../lib/billing/billing";
import type { StoreOffer, StoreSubscription } from "../../lib/billing/store-offer";
import {
  buyStoreSubscription,
  loadStoreOffer,
  loadStoreSubscription,
  restoreStoreSubscription,
} from "../../lib/billing/store-purchases";
import { useContentBottomInset } from "../../lib/layout/content-bottom-inset";
import { useMobileTokens } from "../../lib/native/native";
import { useSave } from "../../lib/query/query";
import { useScreenQuery } from "../../lib/query/screen-query";
import { GlassIconButton } from "../native/glass-icon-button";
import { NativeActionButton } from "../native/native-action-button";
import { NativeSymbol } from "../native/native-symbol";
import { LegalLink, PaywallCrew, PaywallFeatures, paywallStyles as styles } from "./paywall-parts";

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
 */
export function StorePaywall() {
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

  const topBar = (
    <View style={[styles.topBar, { paddingTop: insets.top, height: insets.top + 52 }]}>
      <GlassIconButton
        accessibilityLabel={t`Close`}
        ios="xmark"
        android="close"
        onPress={() => router.back()}
      />
    </View>
  );

  if (started) {
    return (
      <View
        style={[
          styles.screen,
          styles.center,
          { backgroundColor: tokens.background, paddingBottom: contentBottomInset + 16 },
        ]}
      >
        <View style={styles.done}>
          <NativeSymbol
            ios="checkmark.circle.fill"
            android="checkmark-circle"
            size={64}
            color={tokens.success}
          />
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
        {topBar}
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
  const pendingOnServer = Boolean(subscription?.active);
  const terms = offer.trialDays
    ? t`${ph({ days: offer.trialDays })} days free, then ${ph({ price: offer.price })} / month. Cancel anytime.`
    : t`${ph({ price: offer.price })} / month. Cancel anytime.`;

  return (
    <View style={[styles.screen, { backgroundColor: tokens.background }]}>
      {topBar}
      <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="never">
        <View style={styles.hero}>
          <PaywallCrew />
          <Text accessibilityRole="header" style={[styles.title, { color: tokens.foreground }]}>
            {t`Put your bots to work`}
          </Text>
          <Text style={[styles.lead, { color: tokens.mutedForeground }]}>
            {pendingOnServer
              ? t`Your subscription is active. It can take a minute to reach your account.`
              : t`A subscription is required to use SparkAI.`}
          </Text>
        </View>
        <PaywallFeatures />
      </ScrollView>
      <View
        style={[
          styles.stickyFooter,
          {
            backgroundColor: tokens.background,
            borderTopColor: tokens.border,
            paddingBottom: contentBottomInset + 8,
          },
        ]}
      >
        <View style={styles.footer}>
          {pendingOnServer ? null : (
            <>
              <NativeActionButton
                label={offer.trialDays ? t`Start free trial` : t`Subscribe`}
                busy={buy.pending}
                disabled={busy}
                onPress={() => buy.run(offer)}
              />
              <Text style={[styles.terms, { color: tokens.mutedForeground }]}>{terms}</Text>
            </>
          )}
          <NativeActionButton
            label={t`Restore purchases`}
            prominence={pendingOnServer ? "primary" : "plain"}
            busy={restore.pending}
            disabled={busy}
            onPress={() => restore.run()}
          />
          <View style={styles.legal}>
            <LegalLink label={t`Terms`} url={TERMS_URL} />
            <LegalLink label={t`Privacy`} url={PRIVACY_URL} />
          </View>
        </View>
      </View>
    </View>
  );
}
