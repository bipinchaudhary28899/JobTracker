import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "./api";

/** How long a tab slide takes (240 ms, set in navigation.tsx) plus a little margin. */
const AFTER_SLIDE_MS = 280;

/**
 * Loads data whenever the screen gains focus. Keeps showing the last good data
 * while refreshing; `error` is only set when there's nothing to show.
 *
 * Kept smooth for tab swipes:
 * - a refresh that returns the same data doesn't re-render the screen;
 * - when there's already data on screen, the refresh waits for the slide-in to finish;
 * - a tab that was preloaded (rendered before it's opened) loads right away, so it's ready.
 */
export function useLoad<T>(fetcher: () => Promise<T>, fallbackError = "Couldn't load this.") {
  const navigation = useNavigation();
  const [data, setDataState] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  const shown = useRef<string | null>(null); // JSON of what's on screen, to skip identical refreshes

  const reload = useCallback(async () => {
    try {
      const next = await fetchRef.current();
      const key = JSON.stringify(next) ?? "";
      if (key !== shown.current) {
        shown.current = key;
        setDataState(next);
      }
      setError(null);
    } catch (e) {
      setError(errorMessage(e, fallbackError));
    }
  }, [fallbackError]);

  // Screens may change the data themselves (optimistic updates): the next refresh then always applies.
  const setData = useCallback<Dispatch<SetStateAction<T | null>>>((v) => {
    shown.current = null;
    setDataState(v);
  }, []);

  // Preloaded tab: fetch now, before it's ever opened.
  useEffect(() => {
    if (!navigation.isFocused()) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFocusEffect(useCallback(() => {
    if (shown.current === null) { reload(); return; }
    const t = setTimeout(reload, AFTER_SLIDE_MS);
    return () => clearTimeout(t);
  }, [reload]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  return { data, setData, error, reload, refreshing, onRefresh };
}
