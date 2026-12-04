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
  "#2962ff", // NeoPOP electric cobalt
  "#5989ff", // bright azure
  "#8b5cf6", // vivid violet
  "#0ea5e9", // cyan slate
  "#f59e0b", // amber contrast
  "#64748b", // cool slate
  "#a1a1aa", // neutral zinc
  "#334155", // deep graphite
];

export function SectorDonut({
  exposure,
  numberScale,
  title = "Sector Exposure",
}: SectorDonutProps) {
  if (exposure.length === 0) {
    return (
      <div className="neo-panel p-5 text-xs text-[#45454f] dark:text-[#9c9cac]">
        <div className="neo-eyebrow font-mono">{title}</div>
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
        borderWidth: 2,
        borderColor: "#0d0d0d",
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "62%",
    plugins: {
      legend: { display: false },
    },
  };

  return (
    <div className="neo-panel p-5">
      <div className="neo-eyebrow font-mono">
        {title}
      </div>

      <div className="mt-3.5 grid items-center gap-4 sm:grid-cols-[170px_1fr]">
        <div className="mx-auto flex h-40 w-40 items-center justify-center">
          {canRenderCanvas() ? (
            <Doughnut data={data} options={options} />
          ) : (
            <span className="font-mono text-[11px] text-[#717182]">Chart preview</span>
          )}
        </div>

        <div className="space-y-1.5 text-xs">
          {exposure.map((bucket, idx) => (
            <div
              key={bucket.label}
              className="flex items-center justify-between gap-2 border-b-2 border-[#111111]/10 pb-1.5 last:border-b-0 dark:border-[#262632]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 border border-[#111111] dark:border-white/40"
                  style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                />
                <span className="truncate font-bold text-[#111111] dark:text-[#f4f4ef]">
                  {bucket.label}
                </span>
                <span className="font-mono text-[10px] text-[#555562] dark:text-[#88889a]">
                  ({bucket.count})
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2.5 font-mono num-tabular">
                <span className="text-[#45454f] dark:text-[#9c9cac]">
                  {formatInr(bucket.value, numberScale)}
                </span>
                <span className="w-12 text-right font-bold text-[#111111] dark:text-white">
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
