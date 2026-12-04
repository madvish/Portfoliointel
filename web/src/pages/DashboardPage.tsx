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
                <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  Today&apos;s Portfolio Movers
                </div>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-600 dark:text-[#20C997]">
                      Top Gainers
                    </div>
                    {summary.topGainers.length === 0 ? (
                      <div className="mt-1.5 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">n/a</div>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {summary.topGainers.map((r) => (
                          <li key={r.ticker} className="flex items-center justify-between num-tabular">
                            <Link to={`/stock/${r.ticker}`} className="font-semibold text-[#8585F5] hover:text-[#9292FF] hover:underline">
                              {r.ticker}
                            </Link>
                            <span className="font-semibold text-emerald-600 dark:text-[#20C997]">
                              {formatSignedPct(r.dayChangePct)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <div className="text-[11px] font-medium uppercase tracking-wider text-red-600 dark:text-[#F06575]">
                      Top Losers
                    </div>
                    {summary.topLosers.length === 0 ? (
                      <div className="mt-1.5 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">n/a</div>
                    ) : (
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {summary.topLosers.map((r) => (
                          <li key={r.ticker} className="flex items-center justify-between num-tabular">
                            <Link to={`/stock/${r.ticker}`} className="font-semibold text-[#8585F5] hover:text-[#9292FF] hover:underline">
                              {r.ticker}
                            </Link>
                            <span className="font-semibold text-red-600 dark:text-[#F06575]">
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
                <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  Market-Cap Split
                </div>
                <div className="mt-3 flex flex-wrap gap-2.5 text-xs">
                  {summary.marketCapExposure.map((b) => (
                    <div
                      key={b.label}
                      className="saas-card-subtle px-3 py-1.5 num-tabular"
                    >
                      <span className="font-normal text-slate-500 dark:text-[#A0AEC0]">{b.label}: </span>
                      <span className="font-semibold text-slate-900 dark:text-[#E8EDF5]">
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
        <section className="saas-card border-[#8585F5]/30 p-5 text-xs">
          <div className="text-sm font-semibold text-[#8585F5]">
            No Portfolio Loaded in Browser
          </div>
          <p className="mt-1.5 font-normal leading-relaxed text-slate-600 dark:text-[#A0AEC0]">
            Import your CSV (standard or <code>Name,Avg. Price,%</code>) on the{" "}
            <Link to="/portfolio" className="font-medium text-[#8585F5] underline hover:text-[#9292FF]">
              Portfolio
            </Link>{" "}
            page to unlock live KPI cards, sector donut, concentration metrics, and movers. Your holdings stay strictly in browser localStorage.
          </p>
        </section>
      )}

      <section className="saas-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-[#263149]">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
              NSE Watchlist Market Tape
            </h1>
            <p className="mt-0.5 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
              Live-ish NSE EOD/intraday snapshots from pipeline/config/watchlist.json (no holdings stored)
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#A0AEC0]">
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
          <div className="px-5 py-6 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Loading watchlist prices...
          </div>
        ) : pricesError ? (
          <div className="px-5 py-4 text-xs font-medium text-red-600 dark:text-[#F06575]">{pricesError}</div>
        ) : priceItems.length === 0 ? (
          <div className="px-5 py-6 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            n/a (no tickers in watchlist.json or prices.json empty)
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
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
              <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                {priceItems.map((item) => {
                  const stale = isStale(item.as_of, item.freshness);
                  const fc = forecasts?.tickers?.[item.ticker];
                  const upside = fc?.implied_upside_pct ?? null;
                  const upsideClass =
                    upside === null
                      ? "text-slate-500 dark:text-[#A0AEC0]"
                      : upside >= 0
                        ? "text-emerald-600 dark:text-[#20C997]"
                        : "text-red-600 dark:text-[#F06575]";
                  const chg = item.day_change_pct;
                  const chgClass =
                    chg === null
                      ? "text-slate-500 dark:text-[#A0AEC0]"
                      : chg >= 0
                        ? "text-emerald-600 dark:text-[#20C997]"
                        : "text-red-600 dark:text-[#F06575]";

                  return (
                    <tr key={item.ticker} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#182238]/60">
                      <td className="px-5 py-2.5 font-semibold">
                        <Link
                          to={`/stock/${item.ticker}`}
                          className="text-[#8585F5] hover:text-[#9292FF] hover:underline"
                        >
                          {item.ticker}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                        {formatInr(item.ltp, "exact", item.reason ?? undefined)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${chgClass}`}>
                        {formatSignedPct(chg)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-500 dark:text-[#A0AEC0] num-tabular">
                        {formatInr(item.low_52w, "exact")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-500 dark:text-[#A0AEC0] num-tabular">
                        {formatInr(item.high_52w, "exact")}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${upsideClass}`}>
                        {upside !== null ? formatSignedPct(upside) : "n/a"}
                      </td>
                      <td className="px-3 py-2.5 text-[11px]">
                        <span
                          title={fc?.confidence_label ?? "unavailable"}
                          className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]"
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
                      <td className="px-4 py-2.5 text-[11px]">
                        {stale ? (
                          <span
                            title={item.reason ?? "Stale or missing price"}
                            className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white"
                          >
                            stale
                          </span>
                        ) : (
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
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
