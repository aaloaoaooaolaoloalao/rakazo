import { useLingui } from "@lingui/react/macro";
import type { Href, NativeStackNavigationProp } from "expo-router";
import { useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import { currentApiBase, selectedSpaceId, spaceSelectionSeq } from "../api/api";
import { selectSpace } from "../api/api-server";
import { currentSessionGeneration } from "../api/session";
import type { SearchSheetRow } from "./search-sheet";

/**
 * Opens a search result, switching Space first when it lives in another one. An open still in
 * flight when the screen loses focus is dropped and its Space switch undone.
 */
export function useOpenSearchRow(navigate: (destination: Href) => void) {
  const { t } = useLingui();
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const opening = useRef(false);
  const attempt = useRef(0);
  const focused = useRef(false);

  const cancelOpen = useCallback(() => {
    attempt.current += 1;
    focused.current = false;
    opening.current = true;
  }, []);

  useFocusEffect(
    useCallback(() => {
      const arm = () => {
        focused.current = true;
        opening.current = false;
      };
      arm();
      // A native dismissal blurs a sheet only once its animation ends, so a pending open is
      // cancelled as soon as the screen starts closing, and re-armed if the gesture is abandoned.
      const unsubscribe = navigation.addListener("transitionStart", (event) => {
        if (event.data.closing) cancelOpen();
        else arm();
      });
      return () => {
        cancelOpen();
        unsubscribe();
      };
    }, [navigation, cancelOpen]),
  );

  const open = async (row: SearchSheetRow) => {
    if (!focused.current || opening.current) return;
    opening.current = true;
    const currentAttempt = ++attempt.current;
    const isCurrent = () => focused.current && attempt.current === currentAttempt;
    const previousSpaceId = selectedSpaceId();
    const generation = currentSessionGeneration();
    const apiBase = currentApiBase();
    let selected = false;
    let selectionSeq: number | undefined;
    let navigated = false;
    try {
      if (row.spaceId) {
        const selection = selectSpace(row.spaceId);
        selectionSeq = spaceSelectionSeq();
        selected = await selection;
        if (
          !isCurrent() ||
          selectionSeq !== spaceSelectionSeq() ||
          (selected && selectedSpaceId() !== row.spaceId)
        )
          return;
        if (!selected) {
          Alert.alert(t`Could not switch spaces`, t`Try again.`);
          return;
        }
      }
      await KeyboardController.dismiss();
      if (
        !isCurrent() ||
        (selectionSeq !== undefined &&
          (selectionSeq !== spaceSelectionSeq() || selectedSpaceId() !== row.spaceId))
      )
        return;
      navigated = true;
      navigate(row.destination);
    } finally {
      // Native dismissal can outlive the switch; newer selections (even pending) own it now.
      if (
        !navigated &&
        !isCurrent() &&
        selected &&
        selectionSeq === spaceSelectionSeq() &&
        previousSpaceId !== row.spaceId &&
        selectedSpaceId() === row.spaceId &&
        generation === currentSessionGeneration() &&
        apiBase === currentApiBase()
      ) {
        await selectSpace(previousSpaceId ?? "").catch(() => false);
      }
      if (isCurrent()) opening.current = false;
    }
  };

  const isIdle = () => focused.current && !opening.current;

  return { open, cancelOpen, isIdle };
}
