import { useLingui } from "@lingui/react/macro";
import { useNavigation, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useLayoutEffect, useState } from "react";
import { useUiLocale } from "../i18n/i18n";
import { showActivity, sparkProductEnabled } from "../spark/product";
import type { CreateAction } from "./create-chooser";
import { visibleCreateMenuItems } from "./create-chooser";

/**
 * Liquid Glass home header: a native search bar, activity on the right, and create on its own
 * glass after it. Returns what is typed in the search bar. Account and integrations sit in the bottom toolbar (`InboxToolbar`), except
 * where Activity is hidden: there account takes the leading corner and integrations its place.
 */
export function useInboxHeader({
  nativeHeader,
  ready,
  hasSession,
  activityMode,
  toggleActivityMode,
  runCreateAction,
  headerTitle,
}: {
  nativeHeader: boolean;
  ready: boolean;
  hasSession: boolean;
  activityMode: boolean;
  toggleActivityMode: () => void;
  runCreateAction: (action: CreateAction) => void;
  headerTitle?: () => ReactNode;
}) {
  const navigation = useNavigation();
  const router = useRouter();
  const { t, i18n } = useLingui();
  const locale = useUiLocale();
  const [search, setSearch] = useState("");
  useLayoutEffect(() => {
    if (!nativeHeader) return;
    const signedIn = ready && hasSession;
    navigation.setOptions({
      headerShown: signedIn,
      headerTransparent: true,
      headerStyle: { backgroundColor: "transparent" },
      // The product name between the buttons, unless a server or organization menu sits there.
      title: sparkProductEnabled() && !headerTitle ? "SparkAI" : "",
      headerTitle,
      headerSearchBarOptions: signedIn
        ? {
            placeholder: t`Search`,
            // Always on top. Hiding the navigation bar while typing would change the header's
            // height, which moves the inbox under it.
            placement: "stacked" as const,
            hideNavigationBar: false,
            obscureBackground: false,
            hideWhenScrolling: false,
            autoCapitalize: "none",
            onChangeText: (event: { nativeEvent: { text: string } }) =>
              setSearch(event.nativeEvent.text),
            onCancelButtonPress: () => setSearch(""),
            onClose: () => setSearch(""),
          }
        : undefined,
      ...(showActivity()
        ? {}
        : {
            unstable_headerLeftItems: () => [
              {
                type: "button" as const,
                label: t`Account`,
                accessibilityLabel: t`Account`,
                icon: { type: "sfSymbol" as const, name: "person.crop.circle" },
                onPress: () => router.push("/account"),
              },
            ],
          }),
      unstable_headerRightItems: () => [
        showActivity()
          ? {
              type: "button" as const,
              label: t`Activity`,
              accessibilityLabel: t`Activity`,
              icon: { type: "sfSymbol" as const, name: activityMode ? "bell.fill" : "bell" },
              selected: activityMode,
              onPress: toggleActivityMode,
            }
          : {
              type: "button" as const,
              label: t`Integrations`,
              accessibilityLabel: t`Integrations`,
              icon: { type: "sfSymbol" as const, name: "square.grid.2x2" },
              onPress: () => router.push("/integrations"),
            },
        {
          type: "menu" as const,
          label: t`Create`,
          accessibilityLabel: t`Create`,
          icon: { type: "sfSymbol" as const, name: "plus" },
          // Creating is a different kind of action from the ways of looking at chats beside it.
          sharesBackground: false,
          menu: {
            // Not a choice to remember: without this iOS ticks the item picked last time.
            multiselectable: true,
            items: visibleCreateMenuItems().map(({ id, label, sfSymbol }) => ({
              type: "action" as const,
              label: i18n._(label),
              icon: { type: "sfSymbol" as const, name: sfSymbol },
              onPress: () => runCreateAction(id),
            })),
          },
        },
      ],
    });
  }, [
    nativeHeader,
    navigation,
    ready,
    hasSession,
    activityMode,
    toggleActivityMode,
    runCreateAction,
    headerTitle,
    router,
    t,
    locale,
  ]);
  return search;
}
