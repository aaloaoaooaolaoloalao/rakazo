import { useLingui } from "@lingui/react/macro";
import { formatBillingDate } from "@rakazo/i18n/billing";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Modal, ScrollView, StyleSheet } from "react-native";
import { errorText } from "../../lib/api/user-error";
import {
  loadStoreCustomerCenter,
  restoreStoreSubscription,
} from "../../lib/billing/store-purchases";
import { useDateLocale } from "../../lib/i18n/i18n";
import { useSideInsets } from "../../lib/layout/side-insets";
import { accountRpcQuery, useSave } from "../../lib/query/query";
import { useScreenQuery } from "../../lib/query/screen-query";
import { SettingsGroup, SettingsRow, useStackedSettings } from "../settings/settings-group";

/**
 * The app store subscription as the server stored it, which is what decides whether agents run,
 * and the store's own sheets to manage or restore it.
 */
export function StoreSubscriptionSettings() {
  const { t } = useLingui();
  const locale = useDateLocale();
  const router = useRouter();
  const sideInsets = useSideInsets();
  const stacked = useStackedSettings();
  const query = useScreenQuery(accountRpcQuery("billing/storeSubscription"));
  const subscription = query.data ?? null;
  const active = subscription?.active === true;

  const [CustomerCenter, setCustomerCenter] = useState<Awaited<
    ReturnType<typeof loadStoreCustomerCenter>
  > | null>(null);
  const closeCustomerCenter = () => {
    setCustomerCenter(null);
    void query.refetch();
  };
  const manage = useSave({
    save: () => loadStoreCustomerCenter(),
    // A component is a function, which a bare state setter would call as an updater.
    onSaved: (view) => setCustomerCenter(() => view),
    onFailed: (error) => Alert.alert(errorText(error)),
  });
  const restore = useSave({
    save: () => restoreStoreSubscription(),
    onSaved: (result) => {
      void query.refetch();
      if (!result?.active) Alert.alert(t`No subscription to restore`);
    },
    onFailed: (error) => Alert.alert(errorText(error)),
  });

  const status =
    query.data === undefined
      ? query.error
        ? t`Could not load billing`
        : undefined
      : active
        ? subscription?.trial
          ? t`Free trial`
          : t`Active`
        : t`Not subscribed`;
  const date =
    active && subscription?.expiresAt ? formatBillingDate(subscription.expiresAt, locale) : null;

  return (
    <ScrollView
      style={sideInsets}
      contentContainerStyle={[styles.content, stacked && styles.compactContent]}
      contentInsetAdjustmentBehavior="automatic"
    >
      <SettingsGroup>
        <SettingsRow title={t`Status`} value={status} />
        {date ? (
          <SettingsRow title={subscription?.willRenew ? t`Renews` : t`Ends`} value={date} />
        ) : null}
      </SettingsGroup>
      <SettingsGroup>
        {active ? (
          <SettingsRow
            accessibilityRole="button"
            title={t`Manage subscription`}
            disabled={manage.pending}
            onPress={() => manage.run()}
          />
        ) : (
          <SettingsRow
            accessibilityRole="button"
            title={t`Subscribe`}
            onPress={() => router.push("/paywall")}
          />
        )}
        <SettingsRow
          accessibilityRole="button"
          title={t`Restore purchases`}
          disabled={restore.pending}
          onPress={() => restore.run()}
        />
      </SettingsGroup>
      {CustomerCenter ? (
        <Modal
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={closeCustomerCenter}
        >
          <CustomerCenter style={styles.customerCenter} onDismiss={closeCustomerCenter} />
        </Modal>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 32, gap: 28 },
  compactContent: { paddingHorizontal: 8 },
  customerCenter: { flex: 1 },
});
