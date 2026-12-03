import { ArcElement, Chart as ChartJS, Legend, Tooltip } from "chart.js";
import { Doughnut } from "react-chartjs-2";
import type { ExposureBucket } from "../lib/analytics/portfolio";
import { canRenderCanvas, formatInr } from "../lib/format";
import type { NumberScale } from "../types/portfolio";

ChartJS.register(ArcElement, Tooltip, Legend);

interface SectorDonutProps {
  exposure: ExposureBucket[];
  numberScale: NumberScale;
  title?: string;
}

const PALETTE = [
  "#0ea5e9", // sky-500 (accent)
  "#6366f1", // indigo-500
  "#f59e0b", // amber-500
  "#14b8a6", // teal-500
  "#8b5cf6", // violet-500
  "#ec4899", // pink-500
  "#64748b", // slate-500
  "#06b6d4", // cyan-500
];

export function SectorDonut({
  exposure,
  numberScale,
  title = "Sector Exposure",
}: SectorDonutProps) {
  if (exposure.length === 0) {
    return (
      <div className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
        <div className="font-mono uppercase tracking-wider">{title}</div>
        <div className="mt-3">n/a (import holdings on Portfolio to view sector weights)</div>
      </div>
    );
  }

  const data = {
    labels: exposure.map((b) => b.label),
    datasets: [
      {
        data: exposure.map((b) => Number(b.weightPct.toFixed(2))),
        backgroundColor: exposure.map((_, idx) => PALETTE[idx % PALETTE.length]),
        borderWidth: 1,
        borderColor: "#18181b",
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "64%",
    plugins: {
      legend: { display: false },
    },
  };

  return (
    <div className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-zinc-400">
        {title}
      </div>

      <div className="mt-3 grid items-center gap-4 sm:grid-cols-[170px_1fr]">
        <div className="mx-auto flex h-40 w-40 items-center justify-center">
          {canRenderCanvas() ? (
            <Doughnut data={data} options={options} />
          ) : (
            <span className="font-mono text-[11px] text-slate-400">Chart preview</span>
          )}
        </div>

        <div className="space-y-1.5 text-xs">
          {exposure.map((bucket, idx) => (
            <div
              key={bucket.label}
              className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-b-0 dark:border-zinc-800/70"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                />
                <span className="truncate font-medium text-slate-800 dark:text-zinc-200">
                  {bucket.label}
                </span>
                <span className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">
                  ({bucket.count})
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2.5 font-mono num-tabular">
                <span className="text-slate-600 dark:text-zinc-400">
                  {formatInr(bucket.value, numberScale)}
                </span>
                <span className="w-12 text-right font-semibold text-slate-900 dark:text-zinc-100">
                  {bucket.weightPct.toFixed(1)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
