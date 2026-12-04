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
  "#7778F5", // Midnight Indigo accent
  "#9F7AEA", // Soft Violet
  "#38BDF8", // Institutional Sky
  "#6366F1", // Deep Indigo
  "#A5A6FA", // Pastel Indigo
  "#64748B", // Cool Slate
  "#475569", // Deep Slate
  "#334155", // Obsidian Blue
];

export function SectorDonut({
  exposure,
  numberScale,
  title = "Sector Exposure",
}: SectorDonutProps) {
  if (exposure.length === 0) {
    return (
      <div className="saas-card p-5 text-xs text-slate-500 dark:text-[#94A3B8]">
        <div className="saas-eyebrow">{title}</div>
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
        borderColor: "#10182B",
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
    <div className="saas-card p-5">
      <div className="saas-eyebrow">
        {title}
      </div>

      <div className="mt-4 grid items-center gap-5 sm:grid-cols-[170px_1fr]">
        <div className="mx-auto flex h-40 w-40 items-center justify-center">
          {canRenderCanvas() ? (
            <Doughnut data={data} options={options} />
          ) : (
            <span className="font-mono text-[11px] text-[#64748B]">Chart preview</span>
          )}
        </div>

        <div className="space-y-2 text-xs">
          {exposure.map((bucket, idx) => (
            <div
              key={bucket.label}
              className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 last:border-b-0 dark:border-[#202B40]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                />
                <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                  {bucket.label}
                </span>
                <span className="font-mono text-[10px] text-slate-400 dark:text-[#64748B]">
                  ({bucket.count})
                </span>
              </div>
              <div className="flex shrink-0 items-baseline gap-2.5 font-mono num-tabular">
                <span className="text-slate-500 dark:text-[#94A3B8]">
                  {formatInr(bucket.value, numberScale)}
                </span>
                <span className="w-12 text-right font-semibold text-slate-900 dark:text-white">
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
