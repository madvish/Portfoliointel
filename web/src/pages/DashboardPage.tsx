import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertsPanel } from "../components/AlertsPanel";
import { DailyBriefCard } from "../components/DailyBriefCard";
import { KpiCards } from "../components/KpiCards";
import { MacroStrip } from "../components/MacroStrip";
import { SectorDonut } from "../components/SectorDonut";
import { Sparkline } from "../components/Sparkline";
import { buildAlerts } from "../lib/analytics/alerts";
import { analyzePortfolio } from "../lib/analytics/portfolio";
import { fetchDataFile } from "../lib/dataClient";
import { formatInr, formatIstTimestamp, formatSignedPct, isStale } from "../lib/format";
import type {
  BriefPayload,
  ForecastsPayload,
  MacroPayload,
  MetaPayload,
  NewsPayload,
  PricesPayload,
} from "../types/data";
import type { Holding, NumberScale } from "../types/portfolio";

interface DashboardPageProps {
  holdings: Holding[];
  numberScale: NumberScale;
  meta: MetaPayload | null;
  metaError: string | null;
}

export function DashboardPage({
  holdings,
  numberScale,
  meta,
  metaError,
}: DashboardPageProps) {
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [macroLoading, setMacroLoading] = useState(true);
  const [macroError, setMacroError] = useState<string | null>(null);

  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [pricesLoading, setPricesLoading] = useState(true);
  const [pricesError, setPricesError] = useState<string | null>(null);
  const [forecasts, setForecasts] = useState<ForecastsPayload | null>(null);
  const [brief, setBrief] = useState<BriefPayload | null>(null);
  const [briefLoading, setBriefLoading] = useState(true);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [news, setNews] = useState<NewsPayload | null>(null);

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
    void fetchDataFile<ForecastsPayload>("forecasts.json").then((res) => {
      if (!active) return;
      setForecasts(res.data);
    });
    void fetchDataFile<BriefPayload>("brief.json").then((res) => {
      if (!active) return;
      setBrief(res.data);
      setBriefError(res.error);
      setBriefLoading(false);
    });
    void fetchDataFile<NewsPayload>("news.json").then((res) => {
      if (!active) return;
      setNews(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  const priceItemsMap = prices?.items ?? {};
  const priceItems = Object.values(priceItemsMap);

  const { summary } = useMemo(
    () => analyzePortfolio(holdings, priceItemsMap, prices?.as_of),
    [holdings, priceItemsMap, prices?.as_of],
  );

  const alerts = useMemo(
    () =>
      buildAlerts({
        meta,
        metaError,
        holdings,
        summary,
        prices: priceItemsMap,
        articles: news?.articles ?? [],
      }),
    [meta, metaError, holdings, summary, priceItemsMap, news],
  );

  return (
    <div className="space-y-5">
      <MacroStrip macro={macro} loading={macroLoading} error={macroError} />

      {holdings.length > 0 ? (
        <>
          <KpiCards summary={summary} numberScale={numberScale} />

          <section className="grid gap-4 lg:grid-cols-2">
            <SectorDonut exposure={summary.sectorExposure} numberScale={numberScale} />

            <div className="space-y-4">
              <div className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                <div className="font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Today&apos;s Portfolio Movers
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                      Top Gainers
                    </div>
                    {summary.topGainers.length === 0 ? (
                      <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">n/a</div>
                    ) : (
                      <ul className="mt-1.5 space-y-1 text-xs">
                        {summary.topGainers.map((r) => (
                          <li key={r.ticker} className="flex items-center justify-between font-mono num-tabular">
                            <Link to={`/stock/${r.ticker}`} className="text-sky-600 hover:underline dark:text-sky-400">
                              {r.ticker}
                            </Link>
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {formatSignedPct(r.dayChangePct)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <div className="font-mono text-[11px] text-red-600 dark:text-red-400">
                      Top Losers
                    </div>
                    {summary.topLosers.length === 0 ? (
                      <div className="mt-1 text-xs text-slate-500 dark:text-zinc-400">n/a</div>
                    ) : (
                      <ul className="mt-1.5 space-y-1 text-xs">
                        {summary.topLosers.map((r) => (
                          <li key={r.ticker} className="flex items-center justify-between font-mono num-tabular">
                            <Link to={`/stock/${r.ticker}`} className="text-sky-600 hover:underline dark:text-sky-400">
                              {r.ticker}
                            </Link>
                            <span className="text-red-600 dark:text-red-400">
                              {formatSignedPct(r.dayChangePct)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                <div className="font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Market-Cap Split
                </div>
                <div className="mt-2.5 flex flex-wrap gap-3 text-xs">
                  {summary.marketCapExposure.map((b) => (
                    <div
                      key={b.label}
                      className="rounded border border-slate-200 px-2.5 py-1.5 font-mono num-tabular dark:border-zinc-800"
                    >
                      <span className="text-slate-500 dark:text-zinc-400">{b.label}: </span>
                      <span className="font-semibold text-slate-900 dark:text-zinc-100">
                        {b.weightPct.toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </>
      ) : (
        <section className="rounded border border-sky-500/30 bg-sky-500/5 p-4 text-xs">
          <div className="font-mono font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            No Portfolio Loaded in Browser
          </div>
          <p className="mt-1 text-slate-600 dark:text-zinc-300">
            Import your CSV (standard or <code>Name,Avg. Price,%</code>) on the{" "}
            <Link to="/portfolio" className="font-semibold text-sky-600 underline dark:text-sky-400">
              Portfolio
            </Link>{" "}
            page to unlock live KPI cards, sector donut, XIRR, and movers. Your holdings stay strictly in browser localStorage.
          </p>
        </section>
      )}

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
          <div className="px-4 py-4 text-xs text-red-600 dark:text-red-400">{pricesError}</div>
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
                  <th className="px-3 py-2 text-right">3Y Upside</th>
                  <th className="px-3 py-2">Tier</th>
                  <th className="px-3 py-2">1Y Trend</th>
                  <th className="px-3 py-2">Freshness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800/80">
                {priceItems.map((item) => {
                  const stale = isStale(item.as_of, item.freshness);
                  const fc = forecasts?.tickers?.[item.ticker];
                  const upside = fc?.implied_upside_pct ?? null;
                  const upsideClass =
                    upside === null
                      ? "text-slate-500 dark:text-zinc-400"
                      : upside >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400";
                  const chg = item.day_change_pct;
                  const chgClass =
                    chg === null
                      ? "text-slate-500 dark:text-zinc-400"
                      : chg >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400";

                  return (
                    <tr key={item.ticker} className="hover:bg-slate-50 dark:hover:bg-zinc-900/90">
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
                      <td className={`px-3 py-2 text-right font-mono font-medium num-tabular ${upsideClass}`}>
                        {upside !== null ? formatSignedPct(upside) : "n/a"}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        <span
                          title={fc?.confidence_label ?? "unavailable"}
                          className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-zinc-700 dark:text-zinc-300"
                        >
                          {fc?.tier ?? "n/a"}
                        </span>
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

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <DailyBriefCard
          brief={brief}
          articles={news?.articles ?? []}
          loading={briefLoading}
          error={briefError}
        />
        <AlertsPanel alerts={alerts} />
      </div>
    </div>
  );
}
