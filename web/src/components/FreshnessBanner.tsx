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
      <div className="border-t border-slate-200 bg-slate-50 px-4 py-1.5 text-[11px] text-slate-500 sm:px-6 dark:border-[#263149] dark:bg-[#182238]/60 dark:text-[#A0AEC0]">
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
      className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-1.5 text-[11px] sm:px-6 dark:border-[#263149] dark:bg-[#182238]/60"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {stale ? (
          <span className="inline-flex items-center rounded-md bg-red-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
            STALE
          </span>
        ) : (
          <span className="inline-flex items-center rounded-md border border-[#8585F5]/30 bg-[#1B1A45] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#8585F5]">
            FRESH
          </span>
        )}
        <span className="font-medium text-slate-700 dark:text-[#E8EDF5] num-tabular">
          as_of: {asOfLabel}
        </span>
        <span className="text-slate-500 dark:text-[#A0AEC0]">
          source: <span className="font-medium text-slate-700 dark:text-[#E8EDF5]">{sourceLabel}</span>
        </span>
        {error ? <span className="font-medium text-red-600 dark:text-[#F06575]">{error}</span> : null}
      </div>

      {meta?.datasets ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-[#A0AEC0]">
          {Object.entries(meta.datasets).map(([name, info]) => {
            const dsStale = isStale(info.as_of, info.freshness);
            return (
              <span
                key={name}
                title={info.reason ?? `${name}: ${formatIstTimestamp(info.as_of)}`}
                className={`rounded-md border px-1.5 py-0.5 font-medium ${
                  dsStale
                    ? "border-red-500/40 bg-red-500/10 text-red-600 dark:text-[#F06575]"
                    : "border-slate-200 bg-white text-slate-600 dark:border-[#263149] dark:bg-[#131E32] dark:text-[#A0AEC0]"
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
