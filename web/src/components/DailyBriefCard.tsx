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
      <section className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
        Loading daily analyst brief...
      </section>
    );
  }

  if (error || !brief) {
    return (
      <section className="rounded border border-red-500/40 bg-red-500/5 p-4 text-xs text-red-600 dark:text-red-400">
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
      className="space-y-3 rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
            Morning Analyst Brief
          </h2>
          <span
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
              isLlm
                ? "border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400"
                : "border-slate-300 bg-slate-100 text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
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
        <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 num-tabular">
          {brief.model} · as_of: {formatIstTimestamp(brief.as_of)}
        </span>
      </div>

      <p className="text-xs leading-relaxed text-slate-800 dark:text-zinc-200">
        {brief.macro_summary || "n/a (no macro summary generated)"}
      </p>

      {impacts.length > 0 ? (
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Watchlist Materiality &amp; News Impact
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {impacts.map((item) => (
              <div
                key={item.ticker}
                className="rounded border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/stock/${item.ticker}`}
                    className="font-mono font-semibold text-sky-600 hover:underline dark:text-sky-400"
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
                          className="rounded border border-slate-300 px-1 py-0.5 font-mono text-[10px] text-slate-600 hover:border-sky-500 hover:text-sky-500 dark:border-zinc-700 dark:text-zinc-400"
                        >
                          #{nid.slice(0, 6)}
                        </a>
                      ) : (
                        <span
                          key={nid}
                          className="rounded border border-slate-300 px-1 py-0.5 font-mono text-[10px] text-slate-500 dark:border-zinc-700 dark:text-zinc-500"
                        >
                          #{nid.slice(0, 6)}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <p className="mt-1 text-slate-700 dark:text-zinc-300">{item.note}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 border-t border-slate-200 pt-3 text-xs dark:border-zinc-800 md:grid-cols-2">
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-red-600 dark:text-red-400">
            Key Risks
          </div>
          <ul className="mt-1.5 space-y-1 text-slate-700 dark:text-zinc-300">
            {risks.length === 0 ? (
              <li className="text-slate-500 dark:text-zinc-400">n/a</li>
            ) : (
              risks.map((r) => <li key={r}>• {r}</li>)
            )}
          </ul>
        </div>
        <div>
          <div className="font-mono text-[11px] uppercase tracking-wider text-sky-600 dark:text-sky-400">
            Watchlist Focus
          </div>
          <ul className="mt-1.5 space-y-1 text-slate-700 dark:text-zinc-300">
            {actions.length === 0 ? (
              <li className="text-slate-500 dark:text-zinc-400">n/a</li>
            ) : (
              actions.map((a) => <li key={a}>• {a}</li>)
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
