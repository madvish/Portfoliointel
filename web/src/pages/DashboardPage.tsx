import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MacroStrip } from "../components/MacroStrip";
import { Sparkline } from "../components/Sparkline";
import { fetchDataFile } from "../lib/dataClient";
import { formatInr, formatIstTimestamp, formatSignedPct, isStale } from "../lib/format";
import type { MacroPayload, PricesPayload } from "../types/data";

export function DashboardPage() {
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [macroLoading, setMacroLoading] = useState(true);
  const [macroError, setMacroError] = useState<string | null>(null);

  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [pricesLoading, setPricesLoading] = useState(true);
  const [pricesError, setPricesError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchDataFile<MacroPayload>("macro.json").then((res) => {
      if (!active) return;
      setMacro(res.data);
      setMacroError(res.error);
      setMacroLoading(false);
    });
    void fetchDataFile<PricesPayload>("prices.json").then((res) => {
      if (!active) return;
      setPrices(res.data);
      setPricesError(res.error);
      setPricesLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const priceItems = prices?.items ? Object.values(prices.items) : [];

  return (
    <div className="space-y-5">
      <MacroStrip macro={macro} loading={macroLoading} error={macroError} />

      <section className="rounded border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-zinc-800">
          <div>
            <h1 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              NSE Watchlist Market Tape
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Live-ish NSE EOD/intraday snapshots from pipeline/config/watchlist.json (no holdings stored)
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
            {prices ? (
              <>
                {isStale(prices.as_of, prices.freshness) ? (
                  <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    STALE
                  </span>
                ) : null}
                <span className="num-tabular">as_of: {formatIstTimestamp(prices.as_of)}</span>
              </>
            ) : null}
          </div>
        </div>

        {pricesLoading ? (
          <div className="px-4 py-6 text-xs text-slate-500 dark:text-zinc-400">
            Loading watchlist prices...
          </div>
        ) : pricesError ? (
          <div className="px-4 py-4 text-xs text-red-600 dark:text-red-400">
            {pricesError}
          </div>
        ) : priceItems.length === 0 ? (
          <div className="px-4 py-6 text-xs text-slate-500 dark:text-zinc-400">
            n/a (no tickers in watchlist.json or prices.json empty)
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="px-4 py-2">Ticker</th>
                  <th className="px-3 py-2 text-right">LTP (INR)</th>
                  <th className="px-3 py-2 text-right">1D %</th>
                  <th className="px-3 py-2 text-right">52W Low</th>
                  <th className="px-3 py-2 text-right">52W High</th>
                  <th className="px-3 py-2">1Y Trend</th>
                  <th className="px-3 py-2">Freshness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800/80">
                {priceItems.map((item) => {
                  const stale = isStale(item.as_of, item.freshness);
                  const chg = item.day_change_pct;
                  const chgClass =
                    chg === null
                      ? "text-slate-500 dark:text-zinc-400"
                      : chg >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400";

                  return (
                    <tr
                      key={item.ticker}
                      className="hover:bg-slate-50 dark:hover:bg-zinc-900/90"
                    >
                      <td className="px-4 py-2 font-mono font-semibold">
                        <Link
                          to={`/stock/${item.ticker}`}
                          className="text-sky-600 hover:underline dark:text-sky-400"
                        >
                          {item.ticker}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-right font-mono num-tabular">
                        {formatInr(item.ltp, "exact", item.reason ?? undefined)}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono font-medium num-tabular ${chgClass}`}>
                        {formatSignedPct(chg)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-600 dark:text-zinc-400 num-tabular">
                        {formatInr(item.low_52w, "exact")}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-600 dark:text-zinc-400 num-tabular">
                        {formatInr(item.high_52w, "exact")}
                      </td>
                      <td className="px-3 py-2">
                        <Sparkline
                          values={item.history_1y.slice(-30).map((p) => p.close)}
                          changePct={chg}
                          width={72}
                          height={20}
                          label={`${item.ticker} 30d trend`}
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {stale ? (
                          <span
                            title={item.reason ?? "Stale or missing price"}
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

      <section className="grid gap-3 md:grid-cols-2">
        <div className="rounded border border-slate-200 bg-white p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Portfolio KPIs & Sector Donut · Phase 2
          </div>
          <p className="mt-1.5 text-slate-600 dark:text-zinc-400">
            Import your CSV holdings on the{" "}
            <Link to="/portfolio" className="text-sky-600 hover:underline dark:text-sky-400">
              Portfolio
            </Link>{" "}
            page once Phase 2 is built. Holdings remain strictly in browser localStorage.
          </p>
        </div>
        <div className="rounded border border-slate-200 bg-white p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Daily Analyst Brief · Phase 6
          </div>
          <p className="mt-1.5 text-slate-600 dark:text-zinc-400">
            Automated morning note grounded in macro moves, watchlist news, and schema-checked
            numbers will appear here in Phase 6.
          </p>
        </div>
      </section>
    </div>
  );
}
