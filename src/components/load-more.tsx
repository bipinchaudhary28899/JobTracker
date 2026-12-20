"use client";

import { useEffect, useRef, useState } from "react";
import { JtLoader } from "@/components/jt-loader";

/**
 * "Load more on scroll" for long lists: renders `step` items, then `step` more whenever the
 * <LoadMore> marker under the list comes near the screen. Starts over when the list changes
 * (new search, filter or sort).
 */
export function useIncremental<T>(items: T[], step = 24) {
  const [count, setCount] = useState(step);
  const [source, setSource] = useState(items);
  if (source !== items) {
    // Adjusting state while rendering (React's pattern for "reset when a prop changes").
    setSource(items);
    setCount(step);
  }
  return {
    visible: items.length > count ? items.slice(0, count) : items,
    hasMore: count < items.length,
    more: () => setCount((c) => c + step),
    shown: Math.min(count, items.length),
    total: items.length,
  };
}

/** Put right after a list: loads the next batch as it nears the viewport (400px early). */
export function LoadMore({ hasMore, onMore, label }: { hasMore: boolean; onMore: () => void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  useEffect(() => { more.current = onMore; });
  useEffect(() => {
    if (!hasMore || !ref.current) return;
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) more.current(); }, { rootMargin: "400px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [hasMore]);
  if (!hasMore) return null;
  return (
    <div ref={ref} className="flex justify-center py-6">
      <JtLoader size={28} label={label ?? "Loading more"} />
    </div>
  );
}
