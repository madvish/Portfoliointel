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
      <div className="border-b border-slate-200 bg-slate-100 px-4 py-1.5 text-xs text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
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
      className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-4 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/90"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {stale ? (
          <span className="inline-flex items-center rounded bg-red-600 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-white">
            STALE
          </span>
        ) : (
          <span className="inline-flex items-center rounded bg-sky-600 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-white">
            FRESH
          </span>
        )}
        <span className="font-mono text-slate-700 dark:text-zinc-200 num-tabular">
          as_of: {asOfLabel}
        </span>
        <span className="text-slate-500 dark:text-zinc-400">
          source: <span className="font-mono">{sourceLabel}</span>
        </span>
        {error ? <span className="text-red-500 dark:text-red-400">{error}</span> : null}
      </div>

      {meta?.datasets ? (
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
          {Object.entries(meta.datasets).map(([name, info]) => {
            const dsStale = isStale(info.as_of, info.freshness);
            return (
              <span
                key={name}
                title={info.reason ?? `${name}: ${formatIstTimestamp(info.as_of)}`}
                className={`rounded border px-1.5 py-0.5 ${
                  dsStale
                    ? "border-red-500/40 text-red-600 dark:text-red-400"
                    : "border-slate-300 text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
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
