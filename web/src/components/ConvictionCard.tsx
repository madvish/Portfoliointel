import type { ConvictionResult } from "../lib/analytics/conviction";

interface ConvictionCardProps {
  conviction: ConvictionResult;
}

function scoreTone(score: number): string {
  if (score >= 70) return "text-[#7778F5]";
  if (score >= 45) return "text-slate-900 dark:text-white";
  return "text-slate-500 dark:text-[#94A3B8]";
}

export function ConvictionCard({ conviction }: ConvictionCardProps) {
  return (
    <section className="saas-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#202B40]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Conviction Score Breakdown
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Weighted 0–100 score across upside, growth, 1Y valuation, news trend, momentum, and liquidity.
          </p>
        </div>

        <div className="text-right font-mono num-tabular">
          <div className={`text-2xl font-semibold ${scoreTone(conviction.totalScore)}`}>
            {conviction.totalScore}
            <span className="text-xs font-normal text-slate-400 dark:text-[#64748B]">/100</span>
          </div>
          {conviction.missingCount > 0 ? (
            <div className="text-[10px] font-medium text-[#7778F5]">
              {conviction.missingCount} neutral fallback(s)
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {conviction.components.map((comp) => (
          <div
            key={comp.key}
            title={comp.reason ?? `${comp.label}: ${comp.rawLabel}`}
            className="space-y-1.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {comp.label}{" "}
                <span className="font-mono text-[10px] font-normal text-slate-400 dark:text-[#64748B]">
                  ({comp.weightPct.toFixed(0)}%)
                </span>
              </span>
              <div className="flex items-center gap-2 font-mono num-tabular">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {comp.rawLabel}
                </span>
                <span className="w-9 text-right font-semibold text-slate-900 dark:text-white">
                  {comp.score}
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#080D1B]">
              <div
                className="h-full rounded-full bg-[#7778F5] transition-all duration-300"
                style={{ width: `${comp.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {conviction.flags.length > 0 ? (
        <ul className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-[11px] font-medium text-[#7778F5] dark:border-[#202B40] dark:text-[#A5A6FA]">
          {conviction.flags.map((flag) => (
            <li key={flag}>• {flag}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
