import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchDataFile } from "../lib/dataClient";
import { formatIstTimestamp, isStale } from "../lib/format";
import type { NewsEventType, NewsPayload } from "../types/data";
import type { Holding } from "../types/portfolio";

interface NewsPageProps {
  holdings: Holding[];
}

type SentimentFilter = "all" | "positive" | "neutral" | "negative";

const EVENT_TYPES: Array<"all" | NewsEventType> = [
  "all",
  "results",
  "guidance",
  "order_win",
  "M&A",
  "USFDA",
  "regulatory",
  "management",
  "rating_change",
  "other",
];

function sentimentTone(score: number | null): string {
  if (score === null) return "text-slate-500 dark:text-[#94A3B8]";
  if (score > 0.1) return "text-emerald-600 dark:text-emerald-400";
  if (score < -0.1) return "text-red-600 dark:text-red-400";
  return "text-slate-600 dark:text-slate-300";
}

function sentimentLabel(score: number | null): string {
  if (score === null) return "n/a";
  const sign = score > 0 ? "+" : "";
  return `${sign}${score.toFixed(2)}`;
}

export function NewsPage({ holdings }: NewsPageProps) {
  const [news, setNews] = useState<NewsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedTicker, setSelectedTicker] = useState("ALL");
  const [selectedEvent, setSelectedEvent] = useState<"all" | NewsEventType>("all");
  const [sentimentFilter, setSentimentFilter] = useState<SentimentFilter>("all");
  const [portfolioOnly, setPortfolioOnly] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchDataFile<NewsPayload>("news.json").then((res) => {
      if (!active) return;
      setNews(res.data);
      setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const holdingTickers = useMemo(
    () => new Set(holdings.map((h) => h.ticker.trim().toUpperCase())),
    [holdings],
  );

  const availableTickers = useMemo(() => {
    const set = new Set<string>();
    for (const art of news?.articles ?? []) {
      for (const t of art.tickers) set.add(t);
    }
    return Array.from(set).sort();
  }, [news]);

  const filteredArticles = useMemo(() => {
    const articles = news?.articles ?? [];
    const q = search.trim().toLowerCase();

    return articles.filter((art) => {
      if (selectedTicker !== "ALL" && !art.tickers.includes(selectedTicker)) {
        return false;
      }
      if (selectedEvent !== "all" && art.event_type !== selectedEvent) {
        return false;
      }
      if (portfolioOnly && !art.tickers.some((t) => holdingTickers.has(t))) {
        return false;
      }
      if (sentimentFilter !== "all") {
        const s = art.sentiment;
        if (s === null) return false;
        if (sentimentFilter === "positive" && s <= 0.1) return false;
        if (sentimentFilter === "negative" && s >= -0.1) return false;
        if (sentimentFilter === "neutral" && (s > 0.1 || s < -0.1)) return false;
      }
      if (q) {
        const hay = `${art.title} ${art.tickers.join(" ")} ${art.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [news, search, selectedTicker, selectedEvent, sentimentFilter, portfolioOnly, holdingTickers]);

  const stats = useMemo(() => {
    let pos = 0;
    let neu = 0;
    let neg = 0;
    for (const art of filteredArticles) {
      if (art.sentiment === null) continue;
      if (art.sentiment > 0.1) pos += 1;
      else if (art.sentiment < -0.1) neg += 1;
      else neu += 1;
    }
    return { pos, neu, neg };
  }, [filteredArticles]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-[#202B40]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            News Intelligence
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Deduplicated 14-day RSS coverage (Google News, ET Markets, Moneycontrol), event tags, and sentiment scoring.
          </p>
        </div>
        {news ? (
          <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
            {isStale(news.as_of, news.freshness) ? (
              <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                STALE
              </span>
            ) : null}
            <span className="num-tabular">as_of: {formatIstTimestamp(news.as_of)}</span>
          </div>
        ) : null}
      </div>

      <div className="saas-card flex flex-wrap items-center gap-2.5 p-3.5 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search headline or ticker..."
          className="saas-input w-52 text-xs"
        />

        <select
          aria-label="Filter by ticker"
          value={selectedTicker}
          onChange={(e) => setSelectedTicker(e.target.value)}
          className="saas-input px-2.5 font-mono text-xs"
        >
          <option value="ALL">All Tickers</option>
          {availableTickers.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by event type"
          value={selectedEvent}
          onChange={(e) => setSelectedEvent(e.target.value as "all" | NewsEventType)}
          className="saas-input px-2.5 font-mono text-xs"
        >
          {EVENT_TYPES.map((ev) => (
            <option key={ev} value={ev}>
              {ev === "all" ? "All Events" : ev}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by sentiment"
          value={sentimentFilter}
          onChange={(e) => setSentimentFilter(e.target.value as SentimentFilter)}
          className="saas-input px-2.5 font-mono text-xs"
        >
          <option value="all">All Sentiment</option>
          <option value="positive">Positive (&gt; +0.1)</option>
          <option value="neutral">Neutral (-0.1..+0.1)</option>
          <option value="negative">Negative (&lt; -0.1)</option>
        </select>

        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={portfolioOnly}
            disabled={holdings.length === 0}
            onChange={(e) => setPortfolioOnly(e.target.checked)}
            className="rounded border-slate-300 text-[#7778F5] focus:ring-[#7778F5] disabled:opacity-40 dark:border-[#202B40]"
          />
          <span>My Holdings Only</span>
        </label>

        <div className="ml-auto flex items-center gap-3 font-mono text-[11px] font-medium text-slate-500 dark:text-[#94A3B8] num-tabular">
          <span>Showing {filteredArticles.length}</span>
          <span className="text-emerald-600 dark:text-emerald-400">+{stats.pos}</span>
          <span>={stats.neu}</span>
          <span className="text-red-600 dark:text-red-400">-{stats.neg}</span>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-slate-500 dark:text-[#94A3B8]">Loading news articles...</div>
      ) : error ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="saas-card p-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
          No news articles match the current filters.
        </div>
      ) : (
        <div className="saas-card divide-y divide-slate-200 overflow-hidden dark:divide-[#202B40]">
          {filteredArticles.map((art) => (
            <article key={art.id} className="space-y-2 px-5 py-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-[#141E36]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <a
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-slate-900 transition-colors hover:text-[#7778F5] hover:underline dark:text-white dark:hover:text-[#A5A6FA]"
                >
                  {art.title}
                </a>
                <div
                  title={art.sentiment_signals?.join(", ") || "Sentiment score"}
                  className="flex shrink-0 items-center gap-1.5 font-mono text-xs"
                >
                  <span className={`font-semibold num-tabular ${sentimentTone(art.sentiment)}`}>
                    {sentimentLabel(art.sentiment)}
                  </span>
                  {art.sentiment_method ? (
                    <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-[#94A3B8]">
                      {art.sentiment_method}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-md bg-[#7778F5]/15 px-2 py-0.5 font-mono text-[10px] font-medium uppercase text-[#5D5EE5] ring-1 ring-[#7778F5]/30 dark:text-[#A5A6FA]">
                  {art.event_type}
                </span>
                {art.tickers.map((t) => (
                  <Link
                    key={t}
                    to={`/stock/${t}`}
                    className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 transition hover:border-[#7778F5] hover:text-[#7778F5] dark:border-[#202B40] dark:bg-[#0B1122] dark:text-slate-200"
                  >
                    {t}
                  </Link>
                ))}
                <span className="font-mono text-slate-500 dark:text-[#94A3B8]">
                  {art.source} · {formatIstTimestamp(art.published_at)}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
