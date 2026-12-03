import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ForecastPanel } from "../components/ForecastPanel";
import { Sparkline } from "../components/Sparkline";
import { fetchDataFile } from "../lib/dataClient";
import { formatInr, formatIstTimestamp, formatSignedPct } from "../lib/format";
import { lookupNseMeta } from "../lib/metadata/nseCatalog";
import type { ForecastsPayload, NewsPayload, PricesPayload } from "../types/data";

export function StockDetailPage() {
  const { ticker: rawTicker = "BEL" } = useParams<{ ticker: string }>();
  const ticker = rawTicker.trim().toUpperCase();
  const navigate = useNavigate();

  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [forecasts, setForecasts] = useState<ForecastsPayload | null>(null);
  const [news, setNews] = useState<NewsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<PricesPayload>("prices.json"),
      fetchDataFile<ForecastsPayload>("forecasts.json"),
      fetchDataFile<NewsPayload>("news.json"),
    ]).then(([pRes, fRes, nRes]) => {
      if (!active) return;
      setPrices(pRes.data);
      setForecasts(fRes.data);
      setNews(nRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const allTickers = Object.keys(prices?.items ?? {}).sort();
  const priceItem = prices?.items?.[ticker] ?? null;
  const forecast = forecasts?.tickers?.[ticker] ?? null;
  const stockNews = (news?.articles ?? []).filter((a) => a.tickers.includes(ticker)).slice(0, 10);
  const meta = lookupNseMeta(ticker);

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
          <div className="flex items-center gap-2.5">
            <h1 className="font-mono text-xl font-bold text-slate-900 dark:text-zinc-100">
              {ticker}
            </h1>
            {meta ? (
              <span className="text-sm text-slate-600 dark:text-zinc-400">
                {meta.name} · {meta.sector} ({meta.marketCapBucket})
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
          </div>
        </div>

        <div className="flex items-center gap-3">
          {priceItem && priceItem.history_1y.length >= 2 ? (
            <Sparkline
              values={priceItem.history_1y.slice(-60).map((p) => p.close)}
              changePct={dayPct}
              width={110}
              height={28}
              label={`${ticker} 60d price`}
            />
          ) : null}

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
      </div>

      {loading ? (
        <div className="text-xs text-slate-500 dark:text-zinc-400">Loading stock intelligence...</div>
      ) : (
        <>
          <ForecastPanel forecast={forecast} ltp={priceItem?.ltp ?? null} />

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

          <section className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
            <span className="font-mono uppercase tracking-wider">Phase 5 Preview:</span>{" "}
            Interactive TradingView price chart, beta/correlation, conviction score (0–100) breakdown, and analyst notes will be added here in Phase 5.
          </section>
        </>
      )}
    </div>
  );
}
