import { useEffect, useRef, useState } from "react";

export interface FetchResult<T> {
  data: T | null;
  error: string | null;
}

/**
 * Triggers a background refresh tick periodically and when returning to a tab
 * (throttled to minIntervalMs so focus switches don't spam requests).
 */
export function useAutoRefreshTick(intervalMs = 300_000, minFocusGapMs = 60_000): number {
  const [tick, setTick] = useState(0);
  const lastTickAtRef = useRef(Date.now());

  useEffect(() => {
    const bumpIfDue = (minGap: number) => {
      const now = Date.now();
      if (now - lastTickAtRef.current < minGap) return;
      lastTickAtRef.current = now;
      setTick((prev) => prev + 1);
    };

    const timer = window.setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        bumpIfDue(intervalMs);
      }
    }, intervalMs);

    const onFocus = () => bumpIfDue(minFocusGapMs);
    const onVisibility = () => {
      if (document.visibilityState === "visible") bumpIfDue(minFocusGapMs);
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs, minFocusGapMs]);

  return tick;
}

export async function fetchDataFile<T>(filename: string): Promise<FetchResult<T>> {
  const base = import.meta.env.BASE_URL ?? "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  const url = `${normalizedBase}data/${filename}`;

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return {
        data: null,
        error: `HTTP ${response.status} loading ${filename}`,
      };
    }
    const payload = (await response.json()) as T;
    return { data: payload, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown fetch error";
    return {
      data: null,
      error: `Failed to load ${filename}: ${message}`,
    };
  }
}
