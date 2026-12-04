import { formatIstTimestamp, isStale } from "../lib/format";
import type { MetaPayload } from "../types/data";

interface FreshnessBannerProps {
  meta: MetaPayload | null;
  loading: boolean;
  error: string | null;
}

export function FreshnessBanner({ meta, loading, error }: FreshnessBannerProps) {
  if (loading) {
    return (
      <div className="border-t-2 border-[#111111]/20 bg-chalk-100 px-4 py-1.5 text-xs font-mono text-[#45454f] sm:px-6 dark:border-[#262632] dark:bg-neoblack-950 dark:text-[#9c9cac]">
        Checking data freshness...
      </div>
    );
  }

  const stale = error !== null || !meta || isStale(meta.as_of, meta.freshness);
  const asOfLabel = meta ? formatIstTimestamp(meta.as_of) : "n/a (meta.json unavailable)";
  const sourceLabel = meta?.source ?? "n/a";

  return (
    <div
      role="status"
      aria-label="Data freshness status"
      className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#111111]/15 bg-chalk-100 px-4 py-1.5 text-[11px] sm:px-6 dark:border-[#262632] dark:bg-neoblack-950"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {stale ? (
          <span className="inline-flex items-center border-2 border-[#111111] bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white dark:border-white/80">
            STALE
          </span>
        ) : (
          <span className="inline-flex items-center border-2 border-[#111111] bg-neopop-500 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-white dark:border-[#e6e6e0]">
            FRESH
          </span>
        )}
        <span className="font-mono font-semibold text-[#111111] dark:text-[#e6e6e0] num-tabular">
          as_of: {asOfLabel}
        </span>
        <span className="text-[#45454f] dark:text-[#8f8fa0]">
          source: <span className="font-mono font-semibold text-[#111111] dark:text-[#c7c7d6]">{sourceLabel}</span>
        </span>
        {error ? <span className="font-semibold text-red-600 dark:text-red-400">{error}</span> : null}
      </div>

      {meta?.datasets ? (
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#45454f] dark:text-[#9c9cac]">
          {Object.entries(meta.datasets).map(([name, info]) => {
            const dsStale = isStale(info.as_of, info.freshness);
            return (
              <span
                key={name}
                title={info.reason ?? `${name}: ${formatIstTimestamp(info.as_of)}`}
                className={`border px-1.5 py-0.5 font-semibold ${
                  dsStale
                    ? "border-red-600 bg-red-500/15 text-red-600 dark:text-red-400"
                    : "border-[#111111]/40 bg-white text-[#111111] dark:border-[#343442] dark:bg-neoblack-900 dark:text-[#c7c7d6]"
                }`}
              >
                {name}:{dsStale ? "stale" : "ok"}
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
