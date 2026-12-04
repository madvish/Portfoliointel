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
              <div className="saas-card p-5">
                <div className="saas-eyebrow">
                  Today&apos;s Portfolio Movers
                </div>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Top Gainers
                    </div>
                    {summary.topGainers.length === 0 ? (
                      <div className="mt-1.5 text-xs text-slate-500 dark:text-[#94A3B8]">n/a</div>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {summary.topGainers.map((r) => (
                          <li key={r.ticker} className="flex items-center justify-between font-mono num-tabular">
                            <Link to={`/stock/${r.ticker}`} className="font-semibold text-[#7778F5] hover:text-[#8F90F7] hover:underline">
                              {r.ticker}
                            </Link>
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">
                              {formatSignedPct(r.dayChangePct)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-red-600 dark:text-red-400">
                      Top Losers
                    </div>
                    {summary.topLosers.length === 0 ? (
                      <div className="mt-1.5 text-xs text-slate-500 dark:text-[#94A3B8]">n/a</div>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {summary.topLosers.map((r) => (
                          <li key={r.ticker} className="flex items-center justify-between font-mono num-tabular">
                            <Link to={`/stock/${r.ticker}`} className="font-semibold text-[#7778F5] hover:text-[#8F90F7] hover:underline">
                              {r.ticker}
                            </Link>
                            <span className="font-medium text-red-600 dark:text-red-400">
                              {formatSignedPct(r.dayChangePct)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>

              <div className="saas-card p-5">
                <div className="saas-eyebrow">
                  Market-Cap Split
                </div>
                <div className="mt-3 flex flex-wrap gap-2.5 text-xs">
                  {summary.marketCapExposure.map((b) => (
                    <div
                      key={b.label}
                      className="saas-card-subtle px-3 py-1.5 font-mono num-tabular"
                    >
                      <span className="text-slate-500 dark:text-[#94A3B8]">{b.label}: </span>
                      <span className="font-semibold text-slate-900 dark:text-white">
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
        <section className="saas-card border-[#7778F5]/35 p-5 text-xs">
          <div className="text-sm font-semibold text-[#7778F5]">
            No Portfolio Loaded in Browser
          </div>
          <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            Import your CSV (standard or <code>Name,Avg. Price,%</code>) on the{" "}
            <Link to="/portfolio" className="font-medium text-[#7778F5] underline hover:text-[#8F90F7]">
              Portfolio
            </Link>{" "}
            page to unlock live KPI cards, sector donut, XIRR, and movers. Your holdings stay strictly in browser localStorage.
          </p>
        </section>
      )}

      <section className="saas-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-[#202B40]">
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
              NSE Watchlist Market Tape
            </h1>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Live-ish NSE EOD/intraday snapshots from pipeline/config/watchlist.json (no holdings stored)
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
            {prices ? (
              <>
                {isStale(prices.as_of, prices.freshness) ? (
                  <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    STALE
                  </span>
                ) : null}
                <span className="num-tabular">as_of: {formatIstTimestamp(prices.as_of)}</span>
              </>
            ) : null}
          </div>
        </div>

        {pricesLoading ? (
          <div className="px-5 py-6 text-xs text-slate-500 dark:text-[#94A3B8]">
            Loading watchlist prices...
          </div>
        ) : pricesError ? (
          <div className="px-5 py-4 text-xs font-medium text-red-600 dark:text-red-400">{pricesError}</div>
        ) : priceItems.length === 0 ? (
          <div className="px-5 py-6 text-xs text-slate-500 dark:text-[#94A3B8]">
            n/a (no tickers in watchlist.json or prices.json empty)
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-[#94A3B8]">
                  <th className="px-5 py-2.5">Ticker</th>
                  <th className="px-3 py-2.5 text-right">LTP (INR)</th>
                  <th className="px-3 py-2.5 text-right">1D %</th>
                  <th className="px-3 py-2.5 text-right">52W Low</th>
                  <th className="px-3 py-2.5 text-right">52W High</th>
                  <th className="px-3 py-2.5 text-right">3Y Upside</th>
                  <th className="px-3 py-2.5">Tier</th>
                  <th className="px-3 py-2.5">1Y Trend</th>
                  <th className="px-4 py-2.5">Freshness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#202B40]">
                {priceItems.map((item) => {
                  const stale = isStale(item.as_of, item.freshness);
                  const fc = forecasts?.tickers?.[item.ticker];
                  const upside = fc?.implied_upside_pct ?? null;
                  const upsideClass =
                    upside === null
                      ? "text-slate-500 dark:text-[#94A3B8]"
                      : upside >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400";
                  const chg = item.day_change_pct;
                  const chgClass =
                    chg === null
                      ? "text-slate-500 dark:text-[#94A3B8]"
                      : chg >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400";

                  return (
                    <tr key={item.ticker} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#141E36]">
                      <td className="px-5 py-2.5 font-mono font-semibold">
                        <Link
                          to={`/stock/${item.ticker}`}
                          className="text-[#7778F5] hover:text-[#8F90F7] hover:underline"
                        >
                          {item.ticker}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium text-slate-900 dark:text-white num-tabular">
                        {formatInr(item.ltp, "exact", item.reason ?? undefined)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono font-medium num-tabular ${chgClass}`}>
                        {formatSignedPct(chg)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-500 dark:text-[#94A3B8] num-tabular">
                        {formatInr(item.low_52w, "exact")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-500 dark:text-[#94A3B8] num-tabular">
                        {formatInr(item.high_52w, "exact")}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono font-medium num-tabular ${upsideClass}`}>
                        {upside !== null ? formatSignedPct(upside) : "n/a"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        <span
                          title={fc?.confidence_label ?? "unavailable"}
                          className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-slate-300"
                        >
                          {fc?.tier ?? "n/a"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <Sparkline
                          values={[...item.history_1y]
                            .sort((a, b) => a.date.localeCompare(b.date))
                            .map((p) => p.close)}
                          width={72}
                          height={20}
                          label={`${item.ticker} 1Y trend`}
                        />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px]">
                        {stale ? (
                          <span
                            title={item.reason ?? "Stale or missing price"}
                            className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white"
                          >
                            stale
                          </span>
                        ) : (
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-[#94A3B8]">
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
