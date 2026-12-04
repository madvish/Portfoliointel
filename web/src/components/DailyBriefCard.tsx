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
      <section className="neo-panel p-5 font-mono text-xs text-[#45454f] dark:text-[#9c9cac]">
        Loading daily analyst brief...
      </section>
    );
  }

  if (error || !brief) {
    return (
      <section className="border-2 border-red-600 bg-red-500/10 p-5 text-xs font-medium text-red-600 dark:text-red-400">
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
      className="neo-panel space-y-3.5 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#111111]/15 pb-3 dark:border-[#2a2a36]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#111111] dark:text-white">
            Morning Analyst Brief
          </h2>
          <span
            className={`border-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
              isLlm
                ? "border-[#111111] bg-neopop-500 text-white dark:border-[#e6e6e0]"
                : "border-[#111111]/40 bg-chalk-100 text-[#45454f] dark:border-[#393947] dark:bg-neoblack-850 dark:text-[#c7c7d6]"
            }`}
          >
            {isLlm ? `LLM · ${brief.provider}` : "TEMPLATE"}
          </span>
          {stale ? (
            <span className="border-2 border-[#111111] bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white dark:border-white/80">
              STALE
            </span>
          ) : null}
        </div>
        <span className="font-mono text-[11px] text-[#555562] dark:text-[#9c9cac] num-tabular">
          {brief.model} · as_of: {formatIstTimestamp(brief.as_of)}
        </span>
      </div>

      <p className="text-[13px] leading-relaxed text-[#111111] dark:text-[#e8e8f0]">
        {brief.macro_summary || "n/a (no macro summary generated)"}
      </p>

      {impacts.length > 0 ? (
        <div className="space-y-2">
          <div className="neo-eyebrow font-mono">
            Watchlist Materiality &amp; News Impact
          </div>
          <div className="grid gap-2.5 md:grid-cols-2">
            {impacts.map((item) => (
              <div
                key={item.ticker}
                className="neo-panel-soft p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/stock/${item.ticker}`}
                    className="font-mono font-bold text-neopop-600 hover:underline dark:text-neopop-300"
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
                          className="border border-[#111111]/40 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#2b2b35] transition hover:border-neopop-500 hover:bg-neopop-500 hover:text-white dark:border-[#393947] dark:text-[#b4b4c4]"
                        >
                          #{nid.slice(0, 6)}
                        </a>
                      ) : (
                        <span
                          key={nid}
                          className="border border-[#111111]/25 px-1.5 py-0.5 font-mono text-[10px] text-[#626270] dark:border-[#2e2e3a] dark:text-[#717182]"
                        >
                          #{nid.slice(0, 6)}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <p className="mt-1.5 leading-relaxed text-[#2b2b35] dark:text-[#d0d0dc]">{item.note}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 border-t-2 border-[#111111]/15 pt-3.5 text-xs dark:border-[#2a2a36] md:grid-cols-2">
        <div>
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-red-600 dark:text-red-400">
            Key Risks
          </div>
          <ul className="mt-1.5 space-y-1 text-[#2b2b35] dark:text-[#d0d0dc]">
            {risks.length === 0 ? (
              <li className="text-[#555562] dark:text-[#88889a]">n/a</li>
            ) : (
              risks.map((r) => <li key={r}>■ {r}</li>)
            )}
          </ul>
        </div>
        <div>
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-neopop-600 dark:text-neopop-300">
            Watchlist Focus
          </div>
          <ul className="mt-1.5 space-y-1 text-[#2b2b35] dark:text-[#d0d0dc]">
            {actions.length === 0 ? (
              <li className="text-[#555562] dark:text-[#88889a]">n/a</li>
            ) : (
              actions.map((a) => <li key={a}>■ {a}</li>)
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
