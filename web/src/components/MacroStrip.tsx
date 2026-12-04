import {
  formatIstTimestamp,
  formatNumber,
  formatSignedPct,
  isStale,
  macroSparklineValues,
} from "../lib/format";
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
      <div className="neo-panel px-4 py-3 font-mono text-xs text-[#45454f] dark:text-[#9c9cac]">
        Loading macro cues...
      </div>
    );
  }

  if (error || !macro) {
    return (
      <div className="border-2 border-red-600 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-600 dark:text-red-400">
        Macro cues unavailable: {error ?? "n/a"}
      </div>
    );
  }

  const items = orderedSeries(macro.series);
  const overallStale = isStale(macro.as_of, macro.freshness);

  return (
    <section aria-label="Global and Indian macro strip" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#45454f] dark:text-[#9c9cac]">
        <div className="flex items-center gap-2 font-mono font-bold uppercase tracking-[0.14em] text-[#111111] dark:text-white">
          <span>Macro Tape · 1Y Trend</span>
          {overallStale ? (
            <span className="border-2 border-[#111111] bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white dark:border-white/80">
              STALE
            </span>
          ) : null}
        </div>
        <span className="font-mono num-tabular">
          as_of: {formatIstTimestamp(macro.as_of)} · {macro.source}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="neo-panel px-4 py-3 text-xs text-[#45454f] dark:text-[#9c9cac]">
          n/a (no macro series populated yet)
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {items.map((item) => {
            const itemStale = isStale(item.as_of, item.freshness);
            const change = item.change_1d_pct;
            const changeColor =
              change === null
                ? "text-[#45454f] dark:text-[#9c9cac]"
                : change >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-600 dark:text-red-400";

            return (
              <div
                key={item.symbol}
                title={item.reason ?? `${item.label} (${item.symbol}) · ${formatIstTimestamp(item.as_of)}`}
                className="neo-panel flex items-center justify-between gap-2 px-3 py-2.5 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:border-neopop-500 dark:hover:border-neopop-400"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11px] font-bold text-[#2b2b35] dark:text-[#d8d8e4]">
                      {item.label}
                    </span>
                    {itemStale ? (
                      <span className="bg-red-600 px-1 font-mono text-[9px] font-bold uppercase text-white">
                        stale
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex items-baseline gap-2 font-mono num-tabular">
                    <span className="text-xs font-bold text-[#111111] dark:text-white">
                      {formatNumber(item.last)}
                    </span>
                    <span className={`text-[11px] font-bold ${changeColor}`}>
                      {formatSignedPct(change)}
                    </span>
                  </div>
                  {item.last === null && item.reason ? (
                    <div className="truncate text-[10px] font-semibold text-red-600 dark:text-red-400">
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
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[#626270] dark:text-[#88889a]">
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
