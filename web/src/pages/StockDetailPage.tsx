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
    ]).then(([pRes, mRes, fRes, nRes, fmRes]) => {
      if (!active) return;
      setPrices(pRes.data);
      setMacro(mRes.data);
      setForecasts(fRes.data);
      setNews(nRes.data);
      setFactorMap(fmRes.data);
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
      ? "text-[#787164] dark:text-[#8f897d]"
      : dayPct >= 0
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-red-600 dark:text-red-400";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8e2d6] pb-3.5 dark:border-[#20242e]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-bold tracking-wide text-[#1a1815] dark:text-[#f5f0e6]">
              {ticker}
            </h1>
            <span className="rounded-md border border-champagne-600/35 bg-champagne-500/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-champagne-700 dark:border-champagne-500/35 dark:text-champagne-300 num-tabular">
              Conviction {conviction.totalScore}/100
            </span>
            {displayName || mcapCr !== null || sector !== "Unclassified" ? (
              <span className="text-sm text-[#645d52] dark:text-[#9c968a]">
                {displayName ? `${displayName} · ` : ""}
                {sector} ({resolvedMcap}
                {mcapCr !== null
                  ? ` · ₹${Math.round(mcapCr).toLocaleString("en-IN")} Cr`
                  : ""}
                )
              </span>
            ) : null}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-4 font-mono text-xs num-tabular">
            <span>
              LTP:{" "}
              <strong className="text-[#1a1815] dark:text-[#f2ede3]">
                {formatInr(priceItem?.ltp, "exact", priceItem?.reason ?? "no snapshot")}
              </strong>
            </span>
            <span className={dayTone}>1D: {formatSignedPct(dayPct)}</span>
            <span className="text-[#787164] dark:text-[#8c877c]">
              52W: {formatInr(priceItem?.low_52w, "exact")} – {formatInr(priceItem?.high_52w, "exact")}
            </span>
            <span title={betaInfo.reason ?? `${betaInfo.points} aligned days`} className="text-[#787164] dark:text-[#8c877c]">
              Beta (1Y): <strong className="text-[#2c2821] dark:text-[#e2ddd2]">{betaInfo.beta ?? "n/a"}</strong>
            </span>
            <span className="text-[#787164] dark:text-[#8c877c]">
              6M Mom: <strong className="text-[#2c2821] dark:text-[#e2ddd2]">{formatSignedPct(mom6m)}</strong>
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
            className="lux-input font-mono text-xs"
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
        <div className="text-xs text-[#787164] dark:text-[#8f897d]">Loading stock intelligence...</div>
      ) : loadError ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/5 p-3.5 text-xs text-red-600 dark:text-red-400">
          Price snapshot error: {loadError}
        </div>
      ) : (
        <>
          <PriceChart ticker={ticker} history={priceItem?.history_1y ?? []} theme={theme} />

          <div className="grid gap-4 lg:grid-cols-2">
            <ConvictionCard conviction={conviction} />

            <section className="lux-panel space-y-4 p-5">
              <div>
                <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
                  Factor Sensitivities ({sector})
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                  {(factorMap?.factors ?? []).map((f) => {
                    const weight = tickerFactors[f.key] ?? 0;
                    return (
                      <div
                        key={f.key}
                        className="lux-panel-soft px-3 py-2 font-mono num-tabular"
                      >
                        <div className="truncate text-[10px] text-[#787164] dark:text-[#8c877c]">
                          {f.label}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-[#1a1815] dark:text-[#f2ede3]">
                          {weight >= 0 ? `+${weight.toFixed(2)}` : weight.toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-[#e8e2d6] pt-3.5 dark:border-[#20242e]">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
                  1Y Return Correlations (Peers)
                </h3>
                {peerCorr.length === 0 ? (
                  <div className="mt-2 text-xs text-[#787164] dark:text-[#8f897d]">
                    n/a (insufficient aligned daily history)
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                    {peerCorr.map((p) => (
                      <Link
                        key={p.peer}
                        to={`/stock/${p.peer}`}
                        className={`rounded-md border px-2.5 py-1 font-mono transition num-tabular ${
                          p.corr > 0.8
                            ? "border-champagne-600/45 bg-champagne-500/12 text-champagne-700 dark:border-champagne-500/40 dark:text-champagne-300"
                            : "border-[#dad3c4] text-[#4b453b] hover:border-champagne-500 dark:border-[#2a2f3c] dark:text-[#c7c1b6]"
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

          <section className="lux-panel p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
                  Research Thesis &amp; Catalyst Checklist (GAMMA PI · localStorage)
                </h2>
                <p className="mt-1 text-[11px] text-[#787164] dark:text-[#8c877c]">
                  Record your variant view vs consensus, ≥5% EBIT materiality driver, timed catalyst, and exit guardrail.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveNote}
                className="lux-btn-primary font-mono"
              >
                {savedNotice ? "Saved ✓" : "Save Note"}
              </button>
            </div>

            <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-[#645d52] dark:text-[#9c968a]">
                  1. Variant View vs Consensus (FaVeS)
                </span>
                <textarea
                  rows={2}
                  value={note.variantView}
                  onChange={(e) => setNote({ ...note, variantView: e.target.value })}
                  placeholder="Where is consensus wrong, and why?"
                  className="lux-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-[#645d52] dark:text-[#9c968a]">
                  2. Critical Factor Materiality (EPIC ≥5% EBIT)
                </span>
                <textarea
                  rows={2}
                  value={note.materiality}
                  onChange={(e) => setNote({ ...note, materiality: e.target.value })}
                  placeholder="Pricing / Cost / Volume driver & quantified EPS impact"
                  className="lux-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-[#645d52] dark:text-[#9c968a]">
                  3. Timed Catalyst (6–18M Window)
                </span>
                <textarea
                  rows={2}
                  value={note.catalyst}
                  onChange={(e) => setNote({ ...note, catalyst: e.target.value })}
                  placeholder="Exact quarter/event when the market recognizes the variance"
                  className="lux-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-[#645d52] dark:text-[#9c968a]">
                  4. Valuation Sanity &amp; Exit Trigger
                </span>
                <textarea
                  rows={2}
                  value={note.valuationSanity}
                  onChange={(e) => setNote({ ...note, valuationSanity: e.target.value })}
                  placeholder="Base/Upside/Downside range & what invalidates the thesis"
                  className="lux-input w-full p-2.5 text-xs"
                />
              </label>
            </div>
          </section>

          <section className="lux-panel p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
                Recent Tagged News ({stockNews.length})
              </h2>
              <Link to="/news" className="font-mono text-xs text-champagne-700 hover:underline dark:text-champagne-300">
                Open News Feed →
              </Link>
            </div>
            {stockNews.length === 0 ? (
              <div className="mt-2.5 text-xs text-[#787164] dark:text-[#8f897d]">
                No recent 14-day articles tagged to {ticker}.
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-[#ece6da] text-xs dark:divide-[#1c202a]">
                {stockNews.map((art) => (
                  <li key={art.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-[#2c2821] transition-colors hover:text-champagne-700 hover:underline dark:text-[#e2ddd2] dark:hover:text-champagne-300"
                    >
                      {art.title}
                    </a>
                    <span className="font-mono text-[11px] text-[#787164] dark:text-[#8c877c]">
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
            }}
          />
        </>
      )}
    </div>
  );
}
