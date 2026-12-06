import { useLingui } from "@lingui/react/macro";
import { bestEffort } from "@rakazo/logging/best-effort";
import type { ComponentProps } from "react";
import type { NativeSymbol } from "../../components/native/native-symbol";
import { currentApiBase } from "../api/api";
import { useUiLocale } from "../i18n/i18n";
import { openInAppPage } from "../platform/open-url";

const SITE = "https://sparkai-agents.vercel.app";

export type DocumentLink = {
  key: string;
  title: string;
  url: string;
  icon: Pick<ComponentProps<typeof NativeSymbol>, "ios" | "android">;
};

/** The legal pages, support and the web app, each opened in the in-app browser. */
export function useDocumentLinks(): DocumentLink[] {
  const { t } = useLingui();
  // The site has Hebrew and English pages; every other language reads the English ones.
  const language = useUiLocale() === "he" ? "he" : "en";
  const page = (path: string) => `${SITE}/${language}${path}`;
  return [
    {
      key: "terms",
      title: t`Terms of use`,
      url: page("/terms"),
      icon: { ios: "doc.text", android: "document-text-outline" },
    },
    {
      key: "privacy",
      title: t`Privacy policy`,
      url: page("/privacy"),
      icon: { ios: "hand.raised", android: "shield-outline" },
    },
    {
      key: "support",
      title: t`Support and account deletion`,
      url: page("/support"),
      icon: { ios: "questionmark.circle", android: "help-circle-outline" },
    },
    {
      key: "web",
      title: t`SparkAI on the web`,
      url: currentApiBase(),
      icon: { ios: "macwindow", android: "desktop-outline" },
    },
    {
      key: "website",
      title: t`Website`,
      url: page(""),
      icon: { ios: "globe", android: "globe-outline" },
    },
  ];
}

export function openDocument(url: string) {
  void bestEffort("open document", openInAppPage(url));
}
