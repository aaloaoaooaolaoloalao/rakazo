import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { native } from "../../lib/native/native";
import { useOpenSearchRow } from "../../lib/search/use-open-search-row";
import { SearchResultList } from "./search-result-list";

/** What the home screen's search bar finds, laid over the inbox while something is typed. */
export function HomeSearchResults({ query, top }: { query: string; top: number }) {
  const router = useRouter();
  const { open } = useOpenSearchRow((destination) => router.push(destination));
  if (!query.trim()) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { paddingTop: top, backgroundColor: native.page }]}>
      <SearchResultList query={query} onOpen={(row) => void open(row)} />
    </View>
  );
}
