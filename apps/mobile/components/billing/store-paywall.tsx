import { ph, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { SPARK_PRODUCT_ORIGIN } from "@rakazo/core";
import { typeScale } from "@rakazo/ui-tokens";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { errorText } from "../../lib/api/user-error";
import { translucentColor } from "../../lib/appearance/color";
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
import {
  LegalLink,
  PAYWALL_ACCENT,
  PaywallAgent,
  PaywallBackdrop,
  PaywallFade,
  PaywallFeatures,
} from "./paywall-parts";
import { PaywallTrialTimeline } from "./paywall-trial-timeline";
import { PaywallDone, PaywallFailed } from "./store-paywall-result";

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
  const [failed, setFailed] = useState(false);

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
      if (result?.active) {
        setFailed(false);
        setStarted(result);
      } else setFailed(true);
    },
    onFailed: () => setFailed(true),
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

  if (started) return <PaywallDone trial={started.trial} onDone={() => router.back()} />;

  if (failed && offer) {
    return (
      <PaywallFailed
        busy={buy.pending}
        close={close}
        onRetry={() => buy.run(offer)}
        onBack={() => setFailed(false)}
      />
    );
  }

  if (!offer) {
    return (
      <View style={[styles.screen, { backgroundColor: tokens.background }]}>
        <PaywallBackdrop />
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
  const planName = offer.pkg.product.title.trim() || t`SparkAI`;
  const showTimeline = Boolean(trialDays) && !pendingOnServer;

  return (
    <View style={[styles.screen, { backgroundColor: tokens.background }]}>
      <PaywallBackdrop />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 56 }]}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <PaywallAgent size={104} />
          <View style={styles.priceBlock}>
            <Text style={[styles.planLabel, { color: tokens.mutedForeground }]}>{planName}</Text>
            <Text
              accessibilityRole="header"
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[styles.price, { color: tokens.foreground }]}
            >
              {offer.price}
            </Text>
            <Text style={[styles.period, { color: tokens.mutedForeground }]}>{t`per month`}</Text>
          </View>
          {pendingOnServer ? (
            <Text style={[styles.lead, { color: tokens.mutedForeground }]}>
              {t`Your subscription is active. It can take a minute to reach your account.`}
            </Text>
          ) : trialDays ? (
            <View
              style={[styles.pill, { backgroundColor: translucentColor(PAYWALL_ACCENT, 0.16) }]}
            >
              <Text style={[styles.pillLabel, { color: PAYWALL_ACCENT }]}>
                {t`${plural(trialDays, { one: "First # day free", other: "First # days free" })}`}
              </Text>
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.plan,
            {
              backgroundColor: translucentColor(PAYWALL_ACCENT, 0.06),
              borderColor: PAYWALL_ACCENT,
            },
          ]}
        >
          <View style={styles.planHeader}>
            <View style={[styles.radio, { borderColor: PAYWALL_ACCENT }]}>
              <View style={[styles.radioDot, { backgroundColor: PAYWALL_ACCENT }]} />
            </View>
            <View style={styles.planName}>
              <Text style={[styles.planTitle, { color: tokens.foreground }]}>{t`Monthly`}</Text>
              <Text style={[styles.planSub, { color: tokens.mutedForeground }]}>
                {t`Cancel anytime`}
              </Text>
            </View>
            <Text style={[styles.planPrice, { color: tokens.foreground }]}>
              {t`${ph({ price: offer.price })} / month`}
            </Text>
          </View>
          <View style={[styles.divider, { backgroundColor: tokens.border }]} />
          <PaywallFeatures />
        </View>

        {showTimeline && trialDays ? (
          <View style={styles.section}>
            <Text
              accessibilityRole="header"
              style={[styles.sectionTitle, { color: tokens.foreground }]}
            >
              {t`How your free trial works`}
            </Text>
            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: translucentColor(tokens.card, 0.72),
                  borderColor: tokens.border,
                },
              ]}
            >
              <PaywallTrialTimeline days={trialDays} price={offer.price} />
            </View>
          </View>
        ) : null}

        <View style={styles.trust}>
          <NativeSymbol
            ios="lock.shield.fill"
            android="shield-checkmark"
            size={15}
            color={tokens.mutedForeground}
          />
          <Text style={[styles.trustLabel, { color: tokens.mutedForeground }]}>
            {Platform.OS === "ios"
              ? t`Paid securely through the App Store`
              : t`Paid securely through Google Play`}
          </Text>
        </View>
      </ScrollView>

      <View style={[styles.topBar, { paddingTop: insets.top, height: insets.top + 52 }]}>
        {pendingOnServer ? (
          <View />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            hitSlop={12}
            onPress={() => restore.run()}
            style={({ pressed }) => [
              styles.restoreChip,
              { backgroundColor: translucentColor(tokens.card, 0.6) },
              pressed && styles.pressed,
            ]}
          >
            {restore.pending ? (
              <ActivityIndicator color={tokens.mutedForeground} />
            ) : (
              <Text style={[styles.restore, { color: tokens.foreground }]}>
                {t`Restore purchases`}
              </Text>
            )}
          </Pressable>
        )}
        {close}
      </View>

      <View
        style={[
          styles.footer,
          { backgroundColor: tokens.background, paddingBottom: contentBottomInset + 8 },
        ]}
      >
        <PaywallFade />
        {pendingOnServer ? (
          <NativeActionButton
            label={t`Restore purchases`}
            busy={restore.pending}
            disabled={busy}
            onPress={() => restore.run()}
          />
        ) : (
          <NativeActionButton
            label={trialDays ? t`Start free trial` : t`Subscribe`}
            busy={buy.pending}
            disabled={busy || preview}
            onPress={() => buy.run(offer)}
          />
        )}
        <Text style={[styles.terms, { color: tokens.mutedForeground }]}>{terms}</Text>
        <View style={styles.legal}>
          <LegalLink label={t`Terms`} url={TERMS_URL} />
          <Text style={[styles.terms, { color: tokens.mutedForeground }]}>·</Text>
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
    position: "absolute",
    top: 0,
    start: 0,
    end: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  restoreChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.5 },
  restore: { ...typeScale.caption, fontWeight: "500" },
  content: {
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 28,
  },
  hero: { alignItems: "center", gap: 14 },
  priceBlock: { alignItems: "center", alignSelf: "stretch" },
  planLabel: { ...typeScale.secondary, fontWeight: "500", textAlign: "center" },
  price: {
    fontSize: 64,
    lineHeight: 72,
    fontWeight: "700",
    letterSpacing: -2,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  period: { ...typeScale.body, textAlign: "center", marginTop: -4 },
  pill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  pillLabel: { ...typeScale.caption, fontWeight: "700" },
  lead: { ...typeScale.body, textAlign: "center" },
  plan: { borderWidth: 1.5, borderRadius: 24, padding: 20, gap: 18 },
  planHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: 12, height: 12, borderRadius: 6 },
  planName: { flex: 1, gap: 2 },
  planTitle: { ...typeScale.headline },
  planSub: { ...typeScale.caption },
  planPrice: { ...typeScale.secondary, fontWeight: "600" },
  divider: { height: StyleSheet.hairlineWidth },
  section: { gap: 12 },
  sectionTitle: { ...typeScale.headline, paddingHorizontal: 4 },
  sectionCard: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, padding: 20 },
  trust: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  trustLabel: { ...typeScale.footnote },
  footer: {
    gap: 10,
    width: "100%",
    maxWidth: FORM_COLUMN_WIDTH,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  terms: { ...typeScale.footnote, textAlign: "center" },
  legal: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 },
  failed: { alignItems: "center", gap: 14, paddingHorizontal: 32 },
});
