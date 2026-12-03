import { useEffect, useState } from "react";
import { Sparkline } from "../components/Sparkline";
import { fetchDataFile } from "../lib/dataClient";
import { formatIstTimestamp, formatNumber, formatSignedPct, isStale } from "../lib/format";
import type { MacroPayload } from "../types/data";

function changeColor(val: number | null): string {
  if (val === null) return "text-slate-500 dark:text-zinc-400";
  return val >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
}

export function MacroPage() {
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchDataFile<MacroPayload>("macro.json").then((res) => {
      if (!active) return;
      setMacro(res.data);
      setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const seriesList = macro?.series ? Object.values(macro.series) : [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3 dark:border-zinc-800">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
            Macro Benchmarks & Cues
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Indian & global macro series (1D / 1M / 1Y changes + 30-day sparkline). Factor sensitivity matrix arrives in Phase 5.
          </p>
        </div>
        {macro ? (
          <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-zinc-400">
            {isStale(macro.as_of, macro.freshness) ? (
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                STALE
              </span>
            ) : null}
            <span className="num-tabular">as_of: {formatIstTimestamp(macro.as_of)}</span>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="text-xs text-slate-500 dark:text-zinc-400">Loading macro benchmarks...</div>
      ) : error ? (
        <div className="rounded border border-red-500/40 bg-red-500/5 p-3 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      ) : seriesList.length === 0 ? (
        <div className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
          n/a (no macro series found in macro.json)
        </div>
      ) : (
        <div className="overflow-x-auto rounded border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                <th className="px-4 py-2.5">Benchmark</th>
                <th className="px-3 py-2.5">Symbol</th>
                <th className="px-3 py-2.5 text-right">Last</th>
                <th className="px-3 py-2.5 text-right">1D %</th>
                <th className="px-3 py-2.5 text-right">1M %</th>
                <th className="px-3 py-2.5 text-right">1Y %</th>
                <th className="px-3 py-2.5">30D Trend</th>
                <th className="px-3 py-2.5">Source / IST as_of</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800/80">
              {seriesList.map((item) => {
                const stale = isStale(item.as_of, item.freshness);
                return (
                  <tr
                    key={item.symbol}
                    className="hover:bg-slate-50 dark:hover:bg-zinc-900/90"
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-zinc-100">
                      {item.label}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-500 dark:text-zinc-400">
                      {item.symbol}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold num-tabular">
                      {formatNumber(item.last, item.reason)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono num-tabular ${changeColor(item.change_1d_pct)}`}>
                      {formatSignedPct(item.change_1d_pct)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono num-tabular ${changeColor(item.change_1m_pct)}`}>
                      {formatSignedPct(item.change_1m_pct)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono num-tabular ${changeColor(item.change_1y_pct)}`}>
                      {formatSignedPct(item.change_1y_pct)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Sparkline
                        values={item.sparkline}
                        changePct={item.change_1d_pct}
                        width={84}
                        height={24}
                        label={`${item.label} sparkline`}
                      />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400 num-tabular">
                      {item.source} · {formatIstTimestamp(item.as_of)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">
                      {stale ? (
                        <span
                          title={item.reason ?? "Stale or missing"}
                          className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white"
                        >
                          stale
                        </span>
                      ) : (
                        <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-zinc-700 dark:text-zinc-300">
                          ok
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
