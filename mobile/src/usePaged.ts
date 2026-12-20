import { useCallback, useEffect, useState } from "react";

/**
 * "Load more on scroll" for long lists: shows `step` items, then `step` more each time the list
 * nears its end. Starts over when the underlying list changes (new search, filter or refresh).
 * Pair with a FlatList: data={items}, onEndReached={more}, onEndReachedThreshold={0.4}.
 */
export function usePaged<T>(list: T[], step = 20) {
  const [count, setCount] = useState(step);
  useEffect(() => { setCount(step); }, [list, step]);
  const more = useCallback(() => setCount((c) => (c < list.length ? c + step : c)), [list.length, step]);
  return { items: list.slice(0, count), more, hasMore: count < list.length, shown: Math.min(count, list.length), total: list.length };
}

/** Rendering settings for long FlatLists: draw a screenful first, then small batches. */
export const LIST_PERF = {
  initialNumToRender: 10,
  maxToRenderPerBatch: 8,
  windowSize: 7,
  removeClippedSubviews: true,
  onEndReachedThreshold: 0.4,
} as const;
