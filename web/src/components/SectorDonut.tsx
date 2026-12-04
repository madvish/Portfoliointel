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
  "#8585F5", // Lavender Indigo
  "#10B981", // Emerald Green
  "#F59E0B", // Amber Gold
  "#06B6D4", // Sky Cyan
  "#F43F5E", // Coral Rose
  "#A855F7", // Orchid Violet
  "#3B82F6", // Azure Blue
  "#EC4899", // Magenta Pink
  "#84CC16", // Lime Green
  "#FB923C", // Tangerine
];

export function SectorDonut({
  exposure,
  numberScale,
  title = "Sector Exposure",
}: SectorDonutProps) {
  if (exposure.length === 0) {
    return (
      <div className="saas-card p-5 text-xs text-slate-500 dark:text-[#A0AEC0]">
        <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">{title}</div>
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
        borderColor: "#131E32",
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "65%",
    plugins: {
      legend: { display: false },
    },
  };

  return (
    <div className="saas-card p-5">
      <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
        {title}
      </div>

      <div className="mt-4 grid items-center gap-5 sm:grid-cols-[170px_1fr]">
        <div className="mx-auto flex h-40 w-40 items-center justify-center">
          {canRenderCanvas() ? (
            <Doughnut data={data} options={options} />
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-[#A0AEC0]">Chart preview</span>
          )}
        </div>

        <div className="space-y-2 text-xs">
          {exposure.map((bucket, idx) => (
            <div
              key={bucket.label}
              className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 last:border-b-0 dark:border-[#263149]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                />
                <span className="truncate font-medium text-slate-800 dark:text-[#E8EDF5]">
                  {bucket.label}
                </span>
                <span className="text-[10px] text-slate-400 dark:text-[#A0AEC0]">
                  ({bucket.count})
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2.5 num-tabular">
                <span className="text-slate-500 dark:text-[#A0AEC0]">
                  {formatInr(bucket.value, numberScale)}
                </span>
                <span className="w-12 text-right font-semibold text-slate-900 dark:text-[#E8EDF5]">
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
