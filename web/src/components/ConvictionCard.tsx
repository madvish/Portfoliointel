import type { ConvictionResult } from "../lib/analytics/conviction";

interface ConvictionCardProps {
  conviction: ConvictionResult;
}

function scoreTone(score: number): string {
  if (score >= 70) return "text-sky-600 dark:text-sky-400";
  if (score >= 45) return "text-slate-900 dark:text-zinc-100";
  return "text-amber-600 dark:text-amber-400";
}

export function ConvictionCard({ conviction }: ConvictionCardProps) {
  return (
    <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-zinc-800">
        <div>
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
            Conviction Score Breakdown
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
            Weighted 0–100 score across upside, growth, 1Y valuation, news trend, momentum, and liquidity.
          </p>
        </div>

        <div className="text-right font-mono num-tabular">
          <div className={`text-2xl font-bold ${scoreTone(conviction.totalScore)}`}>
            {conviction.totalScore}
            <span className="text-xs font-normal text-slate-400">/100</span>
          </div>
          {conviction.missingCount > 0 ? (
            <div className="text-[10px] text-amber-600 dark:text-amber-400">
              {conviction.missingCount} neutral fallback(s)
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {conviction.components.map((comp) => (
          <div
            key={comp.key}
            title={comp.reason ?? `${comp.label}: ${comp.rawLabel}`}
            className="space-y-1 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-700 dark:text-zinc-300">
                {comp.label}{" "}
                <span className="font-mono text-[10px] text-slate-400">
                  ({comp.weightPct.toFixed(0)}%)
                </span>
              </span>
              <div className="flex items-center gap-2 font-mono num-tabular">
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {comp.rawLabel}
                </span>
                <span className="w-9 text-right font-semibold text-slate-900 dark:text-zinc-100">
                  {comp.score}
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded bg-slate-200 dark:bg-zinc-800">
              <div
                className="h-full rounded bg-sky-500"
                style={{ width: `${comp.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {conviction.flags.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-slate-200 pt-2.5 text-[11px] text-amber-700 dark:border-zinc-800 dark:text-amber-400">
          {conviction.flags.map((flag) => (
            <li key={flag}>• {flag}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
