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
      <div className="border-t border-[#e8e2d6] bg-alabaster-100/75 px-4 py-1.5 text-xs text-[#6f685c] sm:px-6 dark:border-[#1c202a] dark:bg-obsidian-900/70 dark:text-[#8f897d]">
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
      className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e8e2d6] bg-alabaster-100/80 px-4 py-1.5 text-[11px] sm:px-6 dark:border-[#1c202a] dark:bg-obsidian-900/65"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {stale ? (
          <span className="inline-flex items-center rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-white">
            STALE
          </span>
        ) : (
          <span className="inline-flex items-center rounded border border-champagne-600/40 bg-champagne-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-champagne-700 dark:border-champagne-500/40 dark:text-champagne-300">
            FRESH
          </span>
        )}
        <span className="font-mono text-[#3d382f] dark:text-[#d5d0c5] num-tabular">
          as_of: {asOfLabel}
        </span>
        <span className="text-[#787164] dark:text-[#7c766b]">
          source: <span className="font-mono text-[#524c41] dark:text-[#a8a296]">{sourceLabel}</span>
        </span>
        {error ? <span className="text-red-600 dark:text-red-400">{error}</span> : null}
      </div>

      {meta?.datasets ? (
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#787164] dark:text-[#868075]">
          {Object.entries(meta.datasets).map(([name, info]) => {
            const dsStale = isStale(info.as_of, info.freshness);
            return (
              <span
                key={name}
                title={info.reason ?? `${name}: ${formatIstTimestamp(info.as_of)}`}
                className={`rounded border px-1.5 py-0.5 ${
                  dsStale
                    ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400"
                    : "border-[#ddd5c7] bg-white/70 text-[#5a5347] dark:border-[#242834] dark:bg-obsidian-950/60 dark:text-[#a9a397]"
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
