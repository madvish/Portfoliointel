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
  if (score === null) return "text-[#787164] dark:text-[#8f897d]";
  if (score > 0.1) return "text-emerald-600 dark:text-emerald-400";
  if (score < -0.1) return "text-red-600 dark:text-red-400";
  return "text-[#5c5549] dark:text-[#ccc6ba]";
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
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#e8e2d6] pb-3 dark:border-[#20242e]">
        <div>
          <h1 className="font-serif text-2xl tracking-tight text-[#1a1815] dark:text-[#f2ede3]">
            News Intelligence
          </h1>
          <p className="mt-1 text-xs text-[#645d52] dark:text-[#9c968a]">
            Deduplicated 14-day RSS coverage (Google News, ET Markets, Moneycontrol), event tags, and sentiment scoring.
          </p>
        </div>
        {news ? (
          <div className="flex items-center gap-2 font-mono text-xs text-[#787164] dark:text-[#8c877c]">
            {isStale(news.as_of, news.freshness) ? (
              <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                STALE
              </span>
            ) : null}
            <span className="num-tabular">as_of: {formatIstTimestamp(news.as_of)}</span>
          </div>
        ) : null}
      </div>

      <div className="lux-panel flex flex-wrap items-center gap-2.5 p-3.5 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search headline or ticker..."
          className="lux-input w-52 text-xs"
        />

        <select
          aria-label="Filter by ticker"
          value={selectedTicker}
          onChange={(e) => setSelectedTicker(e.target.value)}
          className="lux-input px-2.5 font-mono text-xs"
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
          className="lux-input px-2.5 font-mono text-xs"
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
          className="lux-input px-2.5 font-mono text-xs"
        >
          <option value="all">All Sentiment</option>
          <option value="positive">Positive (&gt; +0.1)</option>
          <option value="neutral">Neutral (-0.1..+0.1)</option>
          <option value="negative">Negative (&lt; -0.1)</option>
        </select>

        <label className="inline-flex items-center gap-1.5 font-mono text-xs text-[#5c5549] dark:text-[#c7c1b6]">
          <input
            type="checkbox"
            checked={portfolioOnly}
            disabled={holdings.length === 0}
            onChange={(e) => setPortfolioOnly(e.target.checked)}
            className="rounded border-[#cbc3b4] text-champagne-600 focus:ring-champagne-500 disabled:opacity-40"
          />
          <span>My Holdings Only</span>
        </label>

        <div className="ml-auto flex items-center gap-3 font-mono text-[11px] num-tabular text-[#787164] dark:text-[#8c877c]">
          <span>Showing {filteredArticles.length}</span>
          <span className="text-emerald-600 dark:text-emerald-400">+{stats.pos}</span>
          <span>={stats.neu}</span>
          <span className="text-red-600 dark:text-red-400">-{stats.neg}</span>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-[#787164] dark:text-[#8f897d]">Loading news articles...</div>
      ) : error ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/5 p-3.5 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="lux-panel p-6 text-center text-xs text-[#787164] dark:text-[#8f897d]">
          No news articles match the current filters.
        </div>
      ) : (
        <div className="lux-panel divide-y divide-[#ece6da] overflow-hidden dark:divide-[#1c202a]">
          {filteredArticles.map((art) => (
            <article key={art.id} className="space-y-2 px-5 py-3.5 transition-colors hover:bg-alabaster-100/70 dark:hover:bg-obsidian-850/70">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <a
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-[#1a1815] transition-colors hover:text-champagne-700 hover:underline dark:text-[#f2ede3] dark:hover:text-champagne-300"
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
                    <span className="rounded border border-[#dad3c4] px-1.5 py-0.5 text-[10px] uppercase text-[#787164] dark:border-[#2a2f3c] dark:text-[#8c877c]">
                      {art.sentiment_method}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-md border border-champagne-600/35 bg-champagne-500/12 px-1.5 py-0.5 font-mono text-[10px] uppercase text-champagne-700 dark:border-champagne-500/35 dark:text-champagne-300">
                  {art.event_type}
                </span>
                {art.tickers.map((t) => (
                  <Link
                    key={t}
                    to={`/stock/${t}`}
                    className="rounded border border-[#dad3c4] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#3b362e] transition hover:border-champagne-500 hover:text-champagne-700 dark:border-[#2a2f3c] dark:text-[#d5d0c5] dark:hover:text-champagne-300"
                  >
                    {t}
                  </Link>
                ))}
                <span className="font-mono text-[#787164] dark:text-[#8c877c]">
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
