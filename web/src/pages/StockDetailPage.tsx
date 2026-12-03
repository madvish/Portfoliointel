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
import { formatInr, formatIstTimestamp, formatSignedPct } from "../lib/format";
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
  const sector = holding?.sector || meta?.sector || "Unclassified";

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
        marketCapBucket: holding?.marketCapBucket ?? meta?.marketCapBucket ?? "Unknown",
        weights: convictionWeights,
      }),
    [ticker, priceItem, forecast, stockNews, holding, meta, convictionWeights],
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
      ? "text-slate-500 dark:text-zinc-400"
      : dayPct >= 0
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-red-600 dark:text-red-400";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-zinc-800">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-bold text-slate-900 dark:text-zinc-100">
              {ticker}
            </h1>
            <span className="rounded border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono text-xs font-semibold text-sky-600 dark:text-sky-400 num-tabular">
              Conviction {conviction.totalScore}/100
            </span>
            {meta ? (
              <span className="text-sm text-slate-600 dark:text-zinc-400">
                {meta.name} · {sector} ({meta.marketCapBucket})
              </span>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-4 font-mono text-xs num-tabular">
            <span>
              LTP:{" "}
              <strong className="text-slate-900 dark:text-zinc-100">
                {formatInr(priceItem?.ltp, "exact", priceItem?.reason ?? "no snapshot")}
              </strong>
            </span>
            <span className={dayTone}>1D: {formatSignedPct(dayPct)}</span>
            <span className="text-slate-500 dark:text-zinc-400">
              52W: {formatInr(priceItem?.low_52w, "exact")} – {formatInr(priceItem?.high_52w, "exact")}
            </span>
            <span title={betaInfo.reason ?? `${betaInfo.points} aligned days`} className="text-slate-500 dark:text-zinc-400">
              Beta (1Y): <strong className="text-slate-800 dark:text-zinc-200">{betaInfo.beta ?? "n/a"}</strong>
            </span>
            <span className="text-slate-500 dark:text-zinc-400">
              6M Mom: <strong className="text-slate-800 dark:text-zinc-200">{formatSignedPct(mom6m)}</strong>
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
            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900"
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
        <div className="text-xs text-slate-500 dark:text-zinc-400">Loading stock intelligence...</div>
      ) : loadError ? (
        <div className="rounded border border-red-500/40 bg-red-500/5 p-3 text-xs text-red-600 dark:text-red-400">
          Price snapshot error: {loadError}
        </div>
      ) : (
        <>
          <PriceChart ticker={ticker} history={priceItem?.history_1y ?? []} theme={theme} />

          <div className="grid gap-4 lg:grid-cols-2">
            <ConvictionCard conviction={conviction} />

            <section className="space-y-4 rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div>
                <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                  Factor Sensitivities ({sector})
                </h2>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  {(factorMap?.factors ?? []).map((f) => {
                    const weight = tickerFactors[f.key] ?? 0;
                    return (
                      <div
                        key={f.key}
                        className="rounded border border-slate-200 px-2.5 py-1.5 font-mono num-tabular dark:border-zinc-800"
                      >
                        <div className="truncate text-[10px] text-slate-500 dark:text-zinc-400">
                          {f.label}
                        </div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                          {weight >= 0 ? `+${weight.toFixed(2)}` : weight.toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3 dark:border-zinc-800">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                  1Y Return Correlations (Peers)
                </h3>
                {peerCorr.length === 0 ? (
                  <div className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                    n/a (insufficient aligned daily history)
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    {peerCorr.map((p) => (
                      <Link
                        key={p.peer}
                        to={`/stock/${p.peer}`}
                        className={`rounded border px-2 py-1 font-mono num-tabular ${
                          p.corr > 0.8
                            ? "border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "border-slate-300 text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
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

          <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                  Research Thesis &amp; Catalyst Checklist (GAMMA PI · localStorage)
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                  Record your variant view vs consensus, ≥5% EBIT materiality driver, timed catalyst, and exit guardrail.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveNote}
                className="rounded bg-sky-600 px-3 py-1 font-mono text-xs font-medium text-white hover:bg-sky-500"
              >
                {savedNotice ? "Saved ✓" : "Save Note"}
              </button>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  1. Variant View vs Consensus (FaVeS)
                </span>
                <textarea
                  rows={2}
                  value={note.variantView}
                  onChange={(e) => setNote({ ...note, variantView: e.target.value })}
                  placeholder="Where is consensus wrong, and why?"
                  className="w-full rounded border border-slate-300 bg-slate-50 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  2. Critical Factor Materiality (EPIC ≥5% EBIT)
                </span>
                <textarea
                  rows={2}
                  value={note.materiality}
                  onChange={(e) => setNote({ ...note, materiality: e.target.value })}
                  placeholder="Pricing / Cost / Volume driver & quantified EPS impact"
                  className="w-full rounded border border-slate-300 bg-slate-50 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  3. Timed Catalyst (6–18M Window)
                </span>
                <textarea
                  rows={2}
                  value={note.catalyst}
                  onChange={(e) => setNote({ ...note, catalyst: e.target.value })}
                  placeholder="Exact quarter/event when the market recognizes the variance"
                  className="w-full rounded border border-slate-300 bg-slate-50 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                  4. Valuation Sanity &amp; Exit Trigger
                </span>
                <textarea
                  rows={2}
                  value={note.valuationSanity}
                  onChange={(e) => setNote({ ...note, valuationSanity: e.target.value })}
                  placeholder="Base/Upside/Downside range & what invalidates the thesis"
                  className="w-full rounded border border-slate-300 bg-slate-50 p-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
            </div>
          </section>

          <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
                Recent Tagged News ({stockNews.length})
              </h2>
              <Link to="/news" className="font-mono text-xs text-sky-600 hover:underline dark:text-sky-400">
                Open News Feed →
              </Link>
            </div>
            {stockNews.length === 0 ? (
              <div className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
                No recent 14-day articles tagged to {ticker}.
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200 text-xs dark:divide-zinc-800">
                {stockNews.map((art) => (
                  <li key={art.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-slate-800 hover:text-sky-600 hover:underline dark:text-zinc-200 dark:hover:text-sky-400"
                    >
                      {art.title}
                    </a>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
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
