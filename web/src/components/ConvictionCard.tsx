import type { ConvictionResult } from "../lib/analytics/conviction";

interface ConvictionCardProps {
  conviction: ConvictionResult;
}

function scoreTone(score: number): string {
  if (score >= 70) return "text-[#8585F5]";
  if (score >= 45) return "text-slate-900 dark:text-[#E8EDF5]";
  return "text-slate-500 dark:text-[#A0AEC0]";
}

export function ConvictionCard({ conviction }: ConvictionCardProps) {
  return (
    <section className="saas-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263149]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
            Conviction Score Breakdown
          </h2>
          <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Weighted 0–100 score across upside, growth, 1Y valuation, news trend, momentum, and liquidity.
          </p>
        </div>

        <div className="text-right num-tabular">
          <div className={`text-2xl font-semibold ${scoreTone(conviction.totalScore)}`}>
            {conviction.totalScore}
            <span className="text-xs font-normal text-slate-400 dark:text-[#A0AEC0]">/100</span>
          </div>
          {conviction.missingCount > 0 ? (
            <div className="text-[10px] font-medium text-[#8585F5]">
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
              <span className="font-medium text-slate-700 dark:text-[#E8EDF5]">
                {comp.label}{" "}
                <span className="text-[10px] font-normal text-slate-400 dark:text-[#A0AEC0]">
                  ({comp.weightPct.toFixed(0)}%)
                </span>
              </span>
              <div className="flex items-center gap-2 num-tabular">
                <span className="text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0]">
                  {comp.rawLabel}
                </span>
                <span className="w-9 text-right font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  {comp.score}
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#182238]">
              <div
                className="h-full rounded-full bg-[#8585F5] transition-all duration-300"
                style={{ width: `${comp.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {conviction.flags.length > 0 ? (
        <ul className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-[11px] font-medium text-[#8585F5] dark:border-[#263149]">
          {conviction.flags.map((flag) => (
            <li key={flag}>• {flag}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
