import { formatIstTimestamp, formatNumber, formatSignedPct, isStale } from "../lib/format";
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
      <div className="rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
        Loading macro cues...
      </div>
    );
  }

  if (error || !macro) {
    return (
      <div className="rounded border border-red-500/40 bg-red-500/5 px-3 py-2 text-xs text-red-600 dark:text-red-400">
        Macro cues unavailable: {error ?? "n/a"}
      </div>
    );
  }

  const items = orderedSeries(macro.series);
  const overallStale = isStale(macro.as_of, macro.freshness);

  return (
    <section aria-label="Global and Indian macro strip" className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
        <div className="flex items-center gap-2 font-mono uppercase tracking-wider">
          <span>Macro Tape</span>
          {overallStale ? (
            <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              STALE
            </span>
          ) : null}
        </div>
        <span className="font-mono num-tabular">
          as_of: {formatIstTimestamp(macro.as_of)} · {macro.source}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          n/a (no macro series populated yet)
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {items.map((item) => {
            const itemStale = isStale(item.as_of, item.freshness);
            const change = item.change_1d_pct;
            const changeColor =
              change === null
                ? "text-slate-500 dark:text-zinc-400"
                : change >= 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-600 dark:text-red-400";

            return (
              <div
                key={item.symbol}
                title={item.reason ?? `${item.label} (${item.symbol}) · ${formatIstTimestamp(item.as_of)}`}
                className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/70"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11px] font-medium text-slate-600 dark:text-zinc-300">
                      {item.label}
                    </span>
                    {itemStale ? (
                      <span className="rounded bg-red-600/90 px-1 text-[9px] font-mono uppercase text-white">
                        stale
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-2 font-mono num-tabular">
                    <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      {formatNumber(item.last)}
                    </span>
                    <span className={`text-[11px] font-medium ${changeColor}`}>
                      {formatSignedPct(change)}
                    </span>
                  </div>
                  {item.last === null && item.reason ? (
                    <div className="truncate text-[10px] text-red-500 dark:text-red-400">
                      n/a: {item.reason}
                    </div>
                  ) : null}
                </div>

                <Sparkline
                  values={item.sparkline}
                  changePct={change}
                  width={56}
                  height={20}
                  label={`${item.label} 30d sparkline`}
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
