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
      <section className="saas-card p-5 text-xs text-slate-500 dark:text-[#94A3B8]">
        Loading daily analyst brief...
      </section>
    );
  }

  if (error || !brief) {
    return (
      <section className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-xs font-medium text-red-600 dark:text-red-400">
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
      className="saas-card space-y-4 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#202B40]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Morning Analyst Brief
          </h2>
          <span
            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider ${
              isLlm
                ? "bg-[#7778F5]/15 text-[#5D5EE5] ring-1 ring-[#7778F5]/30 dark:text-[#A5A6FA]"
                : "border border-slate-200 bg-slate-100 text-slate-600 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-[#94A3B8]"
            }`}
          >
            {isLlm ? `LLM · ${brief.provider}` : "TEMPLATE"}
          </span>
          {stale ? (
            <span className="rounded-md bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
              STALE
            </span>
          ) : null}
        </div>
        <span className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] num-tabular">
          {brief.model} · as_of: {formatIstTimestamp(brief.as_of)}
        </span>
      </div>

      <p className="text-[13px] leading-relaxed text-slate-700 dark:text-slate-200">
        {brief.macro_summary || "n/a (no macro summary generated)"}
      </p>

      {impacts.length > 0 ? (
        <div className="space-y-2.5">
          <div className="saas-eyebrow">
            Watchlist Materiality &amp; News Impact
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {impacts.map((item) => (
              <div
                key={item.ticker}
                className="saas-card-subtle p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    to={`/stock/${item.ticker}`}
                    className="font-mono font-semibold text-[#7778F5] hover:text-[#8F90F7] hover:underline"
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
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 transition hover:border-[#7778F5] hover:text-[#7778F5] dark:border-[#202B40] dark:bg-[#10182B] dark:text-[#94A3B8]"
                        >
                          #{nid.slice(0, 6)}
                        </a>
                      ) : (
                        <span
                          key={nid}
                          className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 dark:border-[#202B40] dark:text-[#64748B]"
                        >
                          #{nid.slice(0, 6)}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-[#94A3B8]">{item.note}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 border-t border-slate-200 pt-3.5 text-xs dark:border-[#202B40] md:grid-cols-2">
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-red-600 dark:text-red-400">
            Key Risks
          </div>
          <ul className="mt-2 space-y-1.5 text-slate-600 dark:text-[#94A3B8]">
            {risks.length === 0 ? (
              <li className="text-slate-400 dark:text-[#64748B]">n/a</li>
            ) : (
              risks.map((r) => <li key={r}>• {r}</li>)
            )}
          </ul>
        </div>
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-[#7778F5]">
            Watchlist Focus
          </div>
          <ul className="mt-2 space-y-1.5 text-slate-600 dark:text-[#94A3B8]">
            {actions.length === 0 ? (
              <li className="text-slate-400 dark:text-[#64748B]">n/a</li>
            ) : (
              actions.map((a) => <li key={a}>• {a}</li>)
            )}
          </ul>
        </div>
      </div>
    </section>
  );
}
