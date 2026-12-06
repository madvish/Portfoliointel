import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AskStockPanel } from "../components/AskStockPanel";
import { ConvictionCard } from "../components/ConvictionCard";
import { ForecastPanel } from "../components/ForecastPanel";
import { PriceChart } from "../components/PriceChart";
import { scoreStockConviction } from "../lib/analytics/conviction";
import { resolveTickerFactors } from "../lib/analytics/factors";
import {
  computeBetaVsNifty,
  computeCorrelationMatrix,
  computeMomentum6m,
} from "../lib/analytics/risk";
import { fetchDataFile } from "../lib/dataClient";
import {
  formatInr,
  formatIstTimestamp,
  formatSignedPct,
  resolveMarketCapBucket,
  resolveSector,
} from "../lib/format";
import { lookupNseMeta } from "../lib/metadata/nseCatalog";
import {
  loadStockNote,
  saveStockNote,
  type StockResearchNote,
} from "../lib/storage/research";
import type {
  FactorMapPayload,
  ForecastsPayload,
  MacroPayload,
  NewsPayload,
  PricesPayload,
  ReportsPayload,
} from "../types/data";
import type { ConvictionWeights, Holding, ThemeMode } from "../types/portfolio";

interface StockDetailPageProps {
  holdings: Holding[];
  convictionWeights: ConvictionWeights;
  factorOverrides: Record<string, Record<string, number>>;
  theme: ThemeMode;
}

const EMPTY_NOTE: StockResearchNote = {
  variantView: "",
  materiality: "",
  catalyst: "",
  valuationSanity: "",
  updatedAt: "",
};

export function StockDetailPage({
  holdings,
  convictionWeights,
  factorOverrides,
  theme,
}: StockDetailPageProps) {
  const { ticker: rawTicker = "BEL" } = useParams<{ ticker: string }>();
  const ticker = rawTicker.trim().toUpperCase();
  const navigate = useNavigate();

  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [forecasts, setForecasts] = useState<ForecastsPayload | null>(null);
  const [news, setNews] = useState<NewsPayload | null>(null);
  const [reports, setReports] = useState<ReportsPayload | null>(null);
  const [factorMap, setFactorMap] = useState<FactorMapPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [note, setNote] = useState<StockResearchNote>(() => loadStockNote(ticker) ?? EMPTY_NOTE);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setNote(loadStockNote(ticker) ?? EMPTY_NOTE);
    setSavedNotice(false);
  }, [ticker]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<PricesPayload>("prices.json"),
      fetchDataFile<MacroPayload>("macro.json"),
      fetchDataFile<ForecastsPayload>("forecasts.json"),
      fetchDataFile<NewsPayload>("news.json"),
      fetchDataFile<FactorMapPayload>("factor_map.json"),
      fetchDataFile<ReportsPayload>("reports.json"),
    ]).then(([pRes, mRes, fRes, nRes, fmRes, rRes]) => {
      if (!active) return;
      setPrices(pRes.data);
      setMacro(mRes.data);
      setForecasts(fRes.data);
      setNews(nRes.data);
      setFactorMap(fmRes.data);
      setReports(rRes?.data ?? null);
      setLoadError(pRes.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const priceMap = prices?.items ?? {};
  const allTickers = Object.keys(priceMap).sort();
  const priceItem = priceMap[ticker] ?? null;
  const forecast = forecasts?.tickers?.[ticker] ?? null;
  const stockNews = useMemo(
    () => (news?.articles ?? []).filter((a) => a.tickers.includes(ticker)).slice(0, 10),
    [news, ticker],
  );
  const stockReports = useMemo(
    () => (reports?.stock_reports ?? []).filter((r) => r.tickers.includes(ticker)).slice(0, 8),
    [reports, ticker],
  );
  const meta = lookupNseMeta(ticker);
  const holding = holdings.find((h) => h.ticker.trim().toUpperCase() === ticker);
  const sector = resolveSector(priceItem, holding?.sector || meta?.sector);
  const displayName = meta?.name ?? priceItem?.name ?? null;
  const resolvedMcap = resolveMarketCapBucket(
    priceItem,
    holding?.marketCapBucket ?? meta?.marketCapBucket,
  );
  const mcapCr = priceItem?.market_cap_cr ?? null;

  const niftyHistory = macro?.series?.["^NSEI"]?.history_1y;
  const betaInfo = useMemo(
    () => computeBetaVsNifty(priceItem?.history_1y, niftyHistory),
    [priceItem?.history_1y, niftyHistory],
  );
  const mom6m = useMemo(() => computeMomentum6m(priceItem?.history_1y), [priceItem?.history_1y]);

  const conviction = useMemo(
    () =>
      scoreStockConviction({
        ticker,
        priceItem,
        forecast,
        articles: stockNews,
        marketCapBucket: resolvedMcap,
        weights: convictionWeights,
      }),
    [ticker, priceItem, forecast, stockNews, resolvedMcap, convictionWeights],
  );

  const tickerFactors = useMemo(
    () => resolveTickerFactors(ticker, sector, factorMap, factorOverrides),
    [ticker, sector, factorMap, factorOverrides],
  );

  const peerCorr = useMemo(() => {
    const compareUniverse =
      holdings.length > 1
        ? holdings.map((h) => h.ticker.toUpperCase())
        : allTickers.slice(0, 12);
    if (!compareUniverse.includes(ticker)) compareUniverse.push(ticker);
    const { matrix } = computeCorrelationMatrix(compareUniverse, priceMap);
    const row = matrix[ticker] ?? {};
    return Object.entries(row)
      .filter(([peer, val]) => peer !== ticker && val !== null)
      .map(([peer, val]) => ({ peer, corr: val as number }))
      .sort((a, b) => Math.abs(b.corr) - Math.abs(a.corr))
      .slice(0, 6);
  }, [holdings, allTickers, ticker, priceMap]);

  const handleSaveNote = () => {
    const stamped = { ...note, updatedAt: new Date().toISOString() };
    saveStockNote(ticker, stamped);
    setNote(stamped);
    setSavedNotice(true);
  };

  const dayPct = priceItem?.day_change_pct ?? null;
  const dayTone =
    dayPct === null
      ? "text-slate-500 dark:text-[#A0AEC0]"
      : dayPct >= 0
        ? "text-emerald-600 dark:text-[#20C997]"
        : "text-red-600 dark:text-[#F06575]";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263149]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
              {ticker}
            </h1>
            <span className="rounded-lg bg-[#1B1A45] px-2.5 py-0.5 text-xs font-medium text-[#8585F5] ring-1 ring-[#8585F5]/30 num-tabular">
              Conviction {conviction.totalScore}/100
            </span>
            {displayName || mcapCr !== null || sector !== "Unclassified" ? (
              <span className="text-sm font-normal text-slate-500 dark:text-[#A0AEC0]">
                {displayName ? `${displayName} · ` : ""}
                {sector} ({resolvedMcap}
                {mcapCr !== null
                  ? ` · ₹${Math.round(mcapCr).toLocaleString("en-IN")} Cr`
                  : ""}
                )
              </span>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs num-tabular">
            <span className="text-slate-600 dark:text-[#A0AEC0]">
              LTP:{" "}
              <strong className="font-semibold text-slate-900 dark:text-[#E8EDF5]">
                {formatInr(priceItem?.ltp, "exact", priceItem?.reason ?? "no snapshot")}
              </strong>
            </span>
            <span className={`font-semibold ${dayTone}`}>1D: {formatSignedPct(dayPct)}</span>
            <span className="text-slate-500 dark:text-[#A0AEC0]">
              52W: {formatInr(priceItem?.low_52w, "exact")} – {formatInr(priceItem?.high_52w, "exact")}
            </span>
            <span title={betaInfo.reason ?? `${betaInfo.points} aligned days`} className="text-slate-500 dark:text-[#A0AEC0]">
              Beta (1Y): <strong className="font-semibold text-slate-800 dark:text-[#E8EDF5]">{betaInfo.beta ?? "n/a"}</strong>
            </span>
            <span className="text-slate-500 dark:text-[#A0AEC0]">
              6M Mom: <strong className="font-semibold text-slate-800 dark:text-[#E8EDF5]">{formatSignedPct(mom6m)}</strong>
            </span>
          </div>
        </div>

        {allTickers.length > 0 ? (
          <select
            aria-label="Switch stock"
            value={allTickers.includes(ticker) ? ticker : ""}
            onChange={(e) => {
              if (e.target.value) navigate(`/stock/${e.target.value}`);
            }}
            className="saas-input text-xs font-medium"
          >
            {!allTickers.includes(ticker) ? <option value="">{ticker}</option> : null}
            {allTickers.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {loading ? (
        <div className="text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">Loading stock intelligence...</div>
      ) : loadError ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs font-medium text-red-600 dark:text-[#F06575]">
          Price snapshot error: {loadError}
        </div>
      ) : (
        <>
          <PriceChart ticker={ticker} history={priceItem?.history_1y ?? []} theme={theme} />

          <div className="grid gap-4 lg:grid-cols-2">
            <ConvictionCard conviction={conviction} />

            <section className="saas-card space-y-4 p-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  Factor Sensitivities ({sector})
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                  {(factorMap?.factors ?? []).map((f) => {
                    const weight = tickerFactors[f.key] ?? 0;
                    return (
                      <div
                        key={f.key}
                        className="saas-card-subtle px-3 py-2 num-tabular"
                      >
                        <div className="truncate text-[10px] font-medium uppercase text-slate-500 dark:text-[#A0AEC0]">
                          {f.label}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-[#E8EDF5]">
                          {weight >= 0 ? `+${weight.toFixed(2)}` : weight.toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3.5 dark:border-[#263149]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  1Y Return Correlations (Peers)
                </h3>
                {peerCorr.length === 0 ? (
                  <div className="mt-2 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                    n/a (insufficient aligned daily history)
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                    {peerCorr.map((p) => (
                      <Link
                        key={p.peer}
                        to={`/stock/${p.peer}`}
                        className={`rounded-lg border px-2.5 py-1 font-medium transition num-tabular ${
                          p.corr > 0.8
                            ? "border-[#8585F5]/30 bg-[#1B1A45] text-[#8585F5]"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-[#8585F5] hover:text-[#8585F5] dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0] dark:hover:border-[#8585F5] dark:hover:text-[#E8EDF5]"
                        }`}
                      >
                        {p.peer}: {p.corr.toFixed(2)}
                        {p.corr > 0.8 ? " (!)" : ""}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          <ForecastPanel forecast={forecast} ltp={priceItem?.ltp ?? null} />

          <section className="saas-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  Research Thesis &amp; Catalyst Checklist (GAMMA PI · localStorage)
                </h2>
                <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                  Record your variant view vs consensus, ≥5% EBIT materiality driver, timed catalyst, and exit guardrail.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveNote}
                className="saas-btn-primary"
              >
                {savedNotice ? "Saved ✓" : "Save Note"}
              </button>
            </div>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  1. Variant View vs Consensus (FaVeS)
                </span>
                <textarea
                  rows={2}
                  value={note.variantView}
                  onChange={(e) => setNote({ ...note, variantView: e.target.value })}
                  placeholder="Where is consensus wrong, and why?"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  2. Critical Factor Materiality (EPIC ≥5% EBIT)
                </span>
                <textarea
                  rows={2}
                  value={note.materiality}
                  onChange={(e) => setNote({ ...note, materiality: e.target.value })}
                  placeholder="Pricing / Cost / Volume driver & quantified EPS impact"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  3. Timed Catalyst (6–18M Window)
                </span>
                <textarea
                  rows={2}
                  value={note.catalyst}
                  onChange={(e) => setNote({ ...note, catalyst: e.target.value })}
                  placeholder="Exact quarter/event when the market recognizes the variance"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  4. Valuation Sanity &amp; Exit Trigger
                </span>
                <textarea
                  rows={2}
                  value={note.valuationSanity}
                  onChange={(e) => setNote({ ...note, valuationSanity: e.target.value })}
                  placeholder="Base/Upside/Downside range & what invalidates the thesis"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
            </div>
          </section>

          <section className="saas-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                Sell-Side Research Coverage ({stockReports.length})
              </h2>
              <Link to="/reports" className="text-xs font-medium text-[#8585F5] hover:text-[#9292FF] hover:underline">
                Open Research PDFs →
              </Link>
            </div>
            <div className="mt-3 space-y-2.5">
              {stockReports.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-[#A0AEC0]">
                  No sell-side PDF reports matched {ticker} yet.
                </div>
              ) : (
                stockReports.map((r) => {
                  const upside =
                    typeof r.target_price === "number" &&
                    typeof priceItem?.ltp === "number" &&
                    priceItem.ltp > 0
                      ? ((r.target_price - priceItem.ltp) / priceItem.ltp) * 100
                      : null;
                  return (
                    <div
                      key={r.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-white/[0.06] dark:bg-white/[0.02]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-[#E8EDF5]">
                            {r.title || r.filename}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A0AEC0]">
                            {r.broker || "Sell-side broker"} ·{" "}
                            {r.report_date || formatIstTimestamp(r.published_at)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                            {r.rating || "UNRATED"}
                          </span>
                          {typeof r.target_price === "number" ? (
                            <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                              TP {formatInr(r.target_price)}
                              {upside !== null ? ` (${formatSignedPct(upside)})` : ""}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-[#CBD5E1]">
                        {r.summary}
                      </p>
                      {r.key_points.length > 0 ? (
                        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-[#A0AEC0]">
                          {r.key_points.slice(0, 3).map((pt, idx) => (
                            <li key={idx}>{pt}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="saas-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                Recent Tagged News ({stockNews.length})
              </h2>
              <Link to="/news" className="text-xs font-medium text-[#8585F5] hover:text-[#9292FF] hover:underline">
                Open News Feed →
              </Link>
            </div>
            {stockNews.length === 0 ? (
              <div className="mt-2.5 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                No recent 14-day articles tagged to {ticker}.
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200 text-xs dark:divide-[#263149]">
                {stockNews.map((art) => (
                  <li key={art.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-slate-900 transition-colors hover:text-[#8585F5] hover:underline dark:text-[#E8EDF5] dark:hover:text-[#9292FF]"
                    >
                      {art.title}
                    </a>
                    <span className="font-normal text-[11px] text-slate-500 dark:text-[#A0AEC0]">
                      {art.event_type} · {formatIstTimestamp(art.published_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <AskStockPanel
            ticker={ticker}
            publicContext={{
              ticker,
              sector,
              ltp: priceItem?.ltp ?? null,
              day_change_pct: dayPct,
              beta_1y: betaInfo.beta,
              momentum_6m_pct: mom6m,
              conviction_score: conviction.totalScore,
              forecast,
              factors: tickerFactors,
              recent_news: stockNews.map((a) => ({
                id: a.id,
                title: a.title,
                event_type: a.event_type,
                sentiment: a.sentiment,
                published_at: a.published_at,
              })),
              sell_side_reports: stockReports.map((r) => ({
                id: r.id,
                broker: r.broker,
                rating: r.rating,
                target_price: r.target_price,
                report_date: r.report_date,
                summary: r.summary,
              })),
            }}
          />
        </>
      )}
    </div>
  );
}
