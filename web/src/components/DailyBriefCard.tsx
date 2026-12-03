import { Link } from "react-router-dom";
import { formatIstTimestamp, isStale } from "../lib/format";
import type { BriefPayload, NewsArticle } from "../types/data";

interface DailyBriefCardProps {
  brief: BriefPayload | null;
  articles: NewsArticle[];
  loading: boolean;
  error: string | null;
}

export function DailyBriefCard({
  brief,
  articles,
  loading,
  error,
}: DailyBriefCardProps) {
  if (loading) {
    return (
      <section className="lux-panel p-5 text-xs text-[#787164] dark:text-[#8f897d]">
        Loading daily analyst brief...
      </section>
    );
  }

  if (error || !brief) {
    return (
      <section className="rounded-xl border border-red-500/40 bg-red-500/5 p-5 text-xs text-red-600 dark:text-red-400">
        Daily brief unavailable: {error ?? "n/a"}
      </section>
    );
  }

  const stale = isStale(brief.as_of, brief.freshness);
  const articleMap = new Map(articles.map((a) => [a.id, a]));
  const isLlm = brief.generated_by === "llm";
  const impacts = brief.holdings_impact ?? [];
  const risks = brief.risks ?? [];
  const actions = brief.watchlist_actions ?? [];

  return (
    <section
      aria-label="Daily Analyst Brief"
      className="lux-panel space-y-3.5 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8e2d6] pb-3 dark:border-[#20242e]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
            Morning Analyst Brief
          </h2>
          <span
            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
              isLlm
                ? "border-champagne-600/35 bg-champagne-500/12 text-champagne-700 dark:border-champagne-500/35 dark:text-champagne-300"
                : "border-[#dad3c4] bg-alabaster-100 text-[#6c6559] dark:border-[#2a2f3c] dark:bg-obsidian-850 dark:text-[#b8b2a6]"
            }`}
          >
            {isLlm ? `LLM · ${brief.provider}` : "TEMPLATE"}
          </span>
          {stale ? (
            <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
              STALE
            </span>
          ) : null}
        </div>
        <span className="font-mono text-[11px] text-[#787164] dark:text-[#8c877c] num-tabular">
          {brief.model} · as_of: {formatIstTimestamp(brief.as_of)}
        </span>
      </div>

      <p className="text-[13px] leading-relaxed text-[#2c2821] dark:text-[#e2ddd2]">
        {brief.macro_summary || "n/a (no macro summary generated)"}
      </p>

      {impacts.length > 0 ? (
        <div className="space-y-2">
          <div className="lux-eyebrow font-mono">
            Watchlist Materiality &amp; News Impact
          </div>
          <div className="grid gap-2.5 md:grid-cols-2">
            {impacts.map((item) => (
              <div
                key={item.ticker}
                className="lux-panel-soft p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/stock/${item.ticker}`}
                    className="font-mono font-semibold text-champagne-700 hover:underline dark:text-champagne-300"
                  >
                    {item.ticker}
                  </Link>
                  <div className="flex flex-wrap gap-1">
                    {item.news_ids.map((nid) => {
                      const art = articleMap.get(nid);
                      return art ? (
                        <a
                          key={nid}
                          href={art.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={art.title}
                          className="rounded border border-[#dad3c4] px-1.5 py-0.5 font-mono text-[10px] text-[#645d52] transition hover:border-champagne-500 hover:text-champagne-700 dark:border-[#2a2f3c] dark:text-[#9c968a] dark:hover:text-champagne-300"
                        >
                          #{nid.slice(0, 6)}
                        </a>
                      ) : (
                        <span
                          key={nid}
                          className="rounded border border-[#dad3c4] px-1.5 py-0.5 font-mono text-[10px] text-[#8c877c] dark:border-[#2a2f3c] dark:text-[#6f6b63]"
                        >
                          #{nid.slice(0, 6)}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <p className="mt-1.5 leading-relaxed text-[#464037] dark:text-[#ccc6ba]">{item.note}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 border-t border-[#e8e2d6] pt-3.5 text-xs dark:border-[#20242e] md:grid-cols-2">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-red-600 dark:text-red-400">
            Key Risks
          </div>
          <ul className="mt-1.5 space-y-1 text-[#464037] dark:text-[#ccc6ba]">
            {risks.length === 0 ? (
              <li className="text-[#787164] dark:text-[#8c877c]">n/a</li>
            ) : (
              risks.map((r) => <li key={r}>• {r}</li>)
            )}
          </ul>
        </div>
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-champagne-700 dark:text-champagne-300">
            Watchlist Focus
          </div>
          <ul className="mt-1.5 space-y-1 text-[#464037] dark:text-[#ccc6ba]">
            {actions.length === 0 ? (
              <li className="text-[#787164] dark:text-[#8c877c]">n/a</li>
            ) : (
              actions.map((a) => <li key={a}>• {a}</li>)
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
