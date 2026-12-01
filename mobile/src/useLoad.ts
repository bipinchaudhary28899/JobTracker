import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef, useState } from "react";
import { errorMessage } from "./api";

/**
 * Loads data whenever the screen gains focus. Keeps showing the last good data
 * while refreshing; `error` is only set when there's nothing to show.
 */
export function useLoad<T>(fetcher: () => Promise<T>, fallbackError = "Couldn't load this.") {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;

  const reload = useCallback(async () => {
    try {
      setData(await fetchRef.current());
      setError(null);
    } catch (e) {
      setError(errorMessage(e, fallbackError));
    }
  }, [fallbackError]);

  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }, [reload]);

  return { data, setData, error, reload, refreshing, onRefresh };
}
