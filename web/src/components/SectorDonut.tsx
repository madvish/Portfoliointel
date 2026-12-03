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
  "#c8a464", // champagne gold (primary accent)
  "#7b8ea8", // slate blue
  "#9e7f5a", // burnished bronze
  "#6d8c82", // sage slate
  "#8f7d9e", // muted plum
  "#b5946d", // warm sand
  "#626d7f", // steel slate
  "#969084", // warm stone
];

export function SectorDonut({
  exposure,
  numberScale,
  title = "Sector Exposure",
}: SectorDonutProps) {
  if (exposure.length === 0) {
    return (
      <div className="lux-panel p-5 text-xs text-[#787164] dark:text-[#8f897d]">
        <div className="lux-eyebrow font-mono">{title}</div>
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
        borderColor: "#14171f",
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "66%",
    plugins: {
      legend: { display: false },
    },
  };

  return (
    <div className="lux-panel p-5">
      <div className="lux-eyebrow font-mono">
        {title}
      </div>

      <div className="mt-3.5 grid items-center gap-4 sm:grid-cols-[170px_1fr]">
        <div className="mx-auto flex h-40 w-40 items-center justify-center">
          {canRenderCanvas() ? (
            <Doughnut data={data} options={options} />
          ) : (
            <span className="font-mono text-[11px] text-[#8c877c]">Chart preview</span>
          )}
        </div>

        <div className="space-y-1.5 text-xs">
          {exposure.map((bucket, idx) => (
            <div
              key={bucket.label}
              className="flex items-center justify-between gap-2 border-b border-[#ece6da] pb-1.5 last:border-b-0 dark:border-[#1f232d]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                />
                <span className="truncate font-medium text-[#2c2821] dark:text-[#e5e0d5]">
                  {bucket.label}
                </span>
                <span className="font-mono text-[10px] text-[#8c877c] dark:text-[#787267]">
                  ({bucket.count})
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2.5 font-mono num-tabular">
                <span className="text-[#6d665a] dark:text-[#9c968a]">
                  {formatInr(bucket.value, numberScale)}
                </span>
                <span className="w-12 text-right font-semibold text-[#1a1815] dark:text-[#f2ede3]">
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
