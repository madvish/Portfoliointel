import type { ConvictionResult } from "../lib/analytics/conviction";

interface ConvictionCardProps {
  conviction: ConvictionResult;
}

function scoreTone(score: number): string {
  if (score >= 70) return "text-champagne-700 dark:text-champagne-300";
  if (score >= 45) return "text-[#1a1815] dark:text-[#f2ede3]";
  return "text-[#8a7554] dark:text-[#b0976c]";
}

export function ConvictionCard({ conviction }: ConvictionCardProps) {
  return (
    <section className="lux-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8e2d6] pb-3 dark:border-[#20242e]">
        <div>
          <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
            Conviction Score Breakdown
          </h2>
          <p className="mt-1 text-[11px] text-[#787164] dark:text-[#8c877c]">
            Weighted 0–100 score across upside, growth, 1Y valuation, news trend, momentum, and liquidity.
          </p>
        </div>

        <div className="text-right font-mono num-tabular">
          <div className={`text-2xl font-bold ${scoreTone(conviction.totalScore)}`}>
            {conviction.totalScore}
            <span className="text-xs font-normal text-[#8c877c]">/100</span>
          </div>
          {conviction.missingCount > 0 ? (
            <div className="text-[10px] text-champagne-700 dark:text-champagne-400">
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
              <span className="font-medium text-[#3b362e] dark:text-[#d5d0c5]">
                {comp.label}{" "}
                <span className="font-mono text-[10px] text-[#8c877c]">
                  ({comp.weightPct.toFixed(0)}%)
                </span>
              </span>
              <div className="flex items-center gap-2 font-mono num-tabular">
                <span className="text-[11px] text-[#787164] dark:text-[#8f897d]">
                  {comp.rawLabel}
                </span>
                <span className="w-9 text-right font-semibold text-[#1a1815] dark:text-[#f2ede3]">
                  {comp.score}
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e8e2d6] dark:bg-obsidian-800">
              <div
                className="h-full rounded-full bg-champagne-600 dark:bg-champagne-500"
                style={{ width: `${comp.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {conviction.flags.length > 0 ? (
        <ul className="mt-3.5 space-y-1 border-t border-[#e8e2d6] pt-3 text-[11px] text-champagne-700 dark:border-[#20242e] dark:text-champagne-300">
          {conviction.flags.map((flag) => (
            <li key={flag}>• {flag}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
