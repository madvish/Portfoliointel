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
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-[#111111]/15 pb-3 dark:border-[#2a2a36]">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-[#111111] dark:text-white">
            News Intelligence
          </h1>
          <p className="mt-1 text-xs text-[#45454f] dark:text-[#9c9cac]">
            Deduplicated 14-day RSS coverage (Google News, ET Markets, Moneycontrol), event tags, and sentiment scoring.
          </p>
        </div>
        {news ? (
          <div className="flex items-center gap-2 font-mono text-xs text-[#555562] dark:text-[#9c9cac]">
            {isStale(news.as_of, news.freshness) ? (
              <span className="border-2 border-[#111111] bg-red-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white dark:border-white/80">
                STALE
              </span>
            ) : null}
            <span className="num-tabular">as_of: {formatIstTimestamp(news.as_of)}</span>
          </div>
        ) : null}
      </div>

      <div className="neo-panel flex flex-wrap items-center gap-2.5 p-3.5 text-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search headline or ticker..."
          className="neo-input w-52 text-xs"
        />

        <select
          aria-label="Filter by ticker"
          value={selectedTicker}
          onChange={(e) => setSelectedTicker(e.target.value)}
          className="neo-input px-2.5 font-mono text-xs"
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
          className="neo-input px-2.5 font-mono text-xs"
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
          className="neo-input px-2.5 font-mono text-xs"
        >
          <option value="all">All Sentiment</option>
          <option value="positive">Positive (&gt; +0.1)</option>
          <option value="neutral">Neutral (-0.1..+0.1)</option>
          <option value="negative">Negative (&lt; -0.1)</option>
        </select>

        <label className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[#2b2b35] dark:text-[#d0d0dc]">
          <input
            type="checkbox"
            checked={portfolioOnly}
            disabled={holdings.length === 0}
            onChange={(e) => setPortfolioOnly(e.target.checked)}
            className="border-2 border-[#111111] text-neopop-500 focus:ring-neopop-500 disabled:opacity-40"
          />
          <span>My Holdings Only</span>
        </label>

        <div className="ml-auto flex items-center gap-3 font-mono text-[11px] font-bold num-tabular text-[#555562] dark:text-[#9c9cac]">
          <span>Showing {filteredArticles.length}</span>
          <span className="text-emerald-600 dark:text-emerald-400">+{stats.pos}</span>
          <span>={stats.neu}</span>
          <span className="text-red-600 dark:text-red-400">-{stats.neg}</span>
        </div>
      </div>

      {loading ? (
        <div className="font-mono text-xs text-[#45454f] dark:text-[#9c9cac]">Loading news articles...</div>
      ) : error ? (
        <div className="border-2 border-red-600 bg-red-500/10 p-3.5 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </div>
      ) : filteredArticles.length === 0 ? (
        <div className="neo-panel p-6 text-center text-xs text-[#45454f] dark:text-[#9c9cac]">
          No news articles match the current filters.
        </div>
      ) : (
        <div className="neo-panel divide-y-2 divide-[#111111]/10 overflow-hidden dark:divide-[#262632]">
          {filteredArticles.map((art) => (
            <article key={art.id} className="space-y-2 px-5 py-3.5 transition-colors hover:bg-chalk-100 dark:hover:bg-neoblack-850">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <a
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-bold text-[#111111] transition-colors hover:text-neopop-600 hover:underline dark:text-white dark:hover:text-neopop-300"
                >
                  {art.title}
                </a>
                <div
                  title={art.sentiment_signals?.join(", ") || "Sentiment score"}
                  className="flex shrink-0 items-center gap-1.5 font-mono text-xs"
                >
                  <span className={`font-bold num-tabular ${sentimentTone(art.sentiment)}`}>
                    {sentimentLabel(art.sentiment)}
                  </span>
                  {art.sentiment_method ? (
                    <span className="border border-[#111111]/40 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#45454f] dark:border-[#393947] dark:text-[#9c9cac]">
                      {art.sentiment_method}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="border border-[#111111] bg-neopop-500 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white dark:border-white/60">
                  {art.event_type}
                </span>
                {art.tickers.map((t) => (
                  <Link
                    key={t}
                    to={`/stock/${t}`}
                    className="border border-[#111111]/40 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#111111] transition hover:border-neopop-500 hover:bg-neopop-500 hover:text-white dark:border-[#393947] dark:text-[#e8e8f0]"
                  >
                    {t}
                  </Link>
                ))}
                <span className="font-mono text-[#555562] dark:text-[#9c9cac]">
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
