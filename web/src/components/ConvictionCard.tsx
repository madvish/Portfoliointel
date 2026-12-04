import type { ConvictionResult } from "../lib/analytics/conviction";

interface ConvictionCardProps {
  conviction: ConvictionResult;
}

function scoreTone(score: number): string {
  if (score >= 70) return "text-neopop-600 dark:text-neopop-300";
  if (score >= 45) return "text-[#111111] dark:text-white";
  return "text-[#626270] dark:text-[#9c9cac]";
}

export function ConvictionCard({ conviction }: ConvictionCardProps) {
  return (
    <section className="neo-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#111111]/15 pb-3 dark:border-[#2a2a36]">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#111111] dark:text-white">
            Conviction Score Breakdown
          </h2>
          <p className="mt-1 text-[11px] text-[#45454f] dark:text-[#9c9cac]">
            Weighted 0–100 score across upside, growth, 1Y valuation, news trend, momentum, and liquidity.
          </p>
        </div>

        <div className="text-right font-mono num-tabular">
          <div className={`text-2xl font-bold ${scoreTone(conviction.totalScore)}`}>
            {conviction.totalScore}
            <span className="text-xs font-normal text-[#717182]">/100</span>
          </div>
          {conviction.missingCount > 0 ? (
            <div className="text-[10px] font-bold text-neopop-600 dark:text-neopop-300">
              {conviction.missingCount} neutral fallback(s)
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3.5 space-y-2.5">
        {conviction.components.map((comp) => (
          <div
            key={comp.key}
            title={comp.reason ?? `${comp.label}: ${comp.rawLabel}`}
            className="space-y-1 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#111111] dark:text-[#e8e8f0]">
                {comp.label}{" "}
                <span className="font-mono text-[10px] font-normal text-[#626270] dark:text-[#88889a]">
                  ({comp.weightPct.toFixed(0)}%)
                </span>
              </span>
              <div className="flex items-center gap-2 font-mono num-tabular">
                <span className="text-[11px] text-[#555562] dark:text-[#9c9cac]">
                  {comp.rawLabel}
                </span>
                <span className="w-9 text-right font-bold text-[#111111] dark:text-white">
                  {comp.score}
                </span>
              </div>
            </div>
            <div className="h-2 w-full border border-[#111111]/40 bg-chalk-100 dark:border-[#393947] dark:bg-neoblack-950">
              <div
                className="h-full bg-neopop-500"
                style={{ width: `${comp.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {conviction.flags.length > 0 ? (
        <ul className="mt-3.5 space-y-1 border-t-2 border-[#111111]/15 pt-3 text-[11px] font-medium text-neopop-600 dark:border-[#2a2a36] dark:text-neopop-300">
          {conviction.flags.map((flag) => (
            <li key={flag}>■ {flag}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
