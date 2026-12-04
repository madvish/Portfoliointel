import {
  formatIstTimestamp,
  formatNumber,
  formatSignedPct,
  isStale,
  macroSparklineValues,
} from "../lib/format";
import {
  getDailySentiment,
  performanceCardClasses,
  performanceTextClass,
} from "../lib/sentimentTheme";
import type { MacroPayload, MacroSeriesItem } from "../types/data";
import { Sparkline } from "./Sparkline";

interface MacroStripProps {
  macro: MacroPayload | null;
  loading: boolean;
  error: string | null;
}

const ORDERED_SYMBOLS = [
  "^NSEI",
  "^BSESN",
  "^INDIAVIX",
  "^GSPC",
  "^IXIC",
  "DX-Y.NYB",
  "^TNX",
  "BZ=F",
  "GC=F",
  "USDINR=X",
];

function orderedSeries(seriesMap: Record<string, MacroSeriesItem> | undefined): MacroSeriesItem[] {
  if (!seriesMap) return [];
  const seen = new Set<string>();
  const items: MacroSeriesItem[] = [];

  for (const sym of ORDERED_SYMBOLS) {
    const entry = seriesMap[sym];
    if (entry) {
      items.push(entry);
      seen.add(sym);
    }
  }
  for (const [sym, entry] of Object.entries(seriesMap)) {
    if (!seen.has(sym)) {
      items.push(entry);
    }
  }
  return items;
}

export function MacroStrip({ macro, loading, error }: MacroStripProps) {
  if (loading) {
    return (
      <div className="saas-card px-4 py-3 text-xs text-slate-500 dark:text-[#A0AEC0]">
        Loading macro cues...
      </div>
    );
  }

  if (error || !macro) {
    return (
      <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-600 dark:text-[#F06575]">
        Macro cues unavailable: {error ?? "n/a"}
      </div>
    );
  }

  const items = orderedSeries(macro.series);
  const overallStale = isStale(macro.as_of, macro.freshness);

  return (
    <section aria-label="Global and Indian macro strip" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#A0AEC0]">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
          <span>Macro Tape · 1Y Trend</span>
          {overallStale ? (
            <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              STALE
            </span>
          ) : null}
        </div>
        <span className="text-[11px] num-tabular">
          as_of: {formatIstTimestamp(macro.as_of)} · {macro.source}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="saas-card px-4 py-3 text-xs text-slate-500 dark:text-[#A0AEC0]">
          n/a (no macro series populated yet)
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {items.map((item) => {
            const itemStale = isStale(item.as_of, item.freshness);
            const change = item.change_1d_pct;
            const sentiment = getDailySentiment(change);
            const changeColor = performanceTextClass(change);

            return (
              <div
                key={item.symbol}
                data-sentiment={sentiment}
                title={item.reason ?? `${item.label} (${item.symbol}) · ${formatIstTimestamp(item.as_of)}`}
                className={`${performanceCardClasses(change)} flex items-center justify-between gap-2 px-3.5 py-2.5`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11px] font-medium text-slate-700 dark:text-[#E8EDF5]">
                      {item.label}
                    </span>
                    {itemStale ? (
                      <span className="rounded bg-red-600 px-1 text-[9px] font-semibold uppercase text-white">
                        stale
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2 num-tabular">
                    <span className="text-xs font-semibold text-slate-900 dark:text-[#E8EDF5]">
                      {formatNumber(item.last)}
                    </span>
                    <span className={`text-[11px] font-semibold ${changeColor}`}>
                      {formatSignedPct(change)}
                    </span>
                  </div>
                  {item.last === null && item.reason ? (
                    <div className="truncate text-[10px] font-medium text-red-600 dark:text-[#F06575]">
                      n/a: {item.reason}
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <Sparkline
                    values={macroSparklineValues(item)}
                    width={64}
                    height={20}
                    label={`${item.label} 1Y trend`}
                  />
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                    1Y trend
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
