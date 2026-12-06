import { useMemo, useState } from "react";
import { ArcElement, Chart as ChartJS, Legend, Tooltip } from "chart.js";
import { Doughnut } from "react-chartjs-2";
import type { ExposureBucket } from "../lib/analytics/portfolio";
import { canRenderCanvas, formatInr, formatSignedPct } from "../lib/format";
import type { NumberScale } from "../types/portfolio";

ChartJS.register(ArcElement, Tooltip, Legend);

interface SectorDonutProps {
  exposure: ExposureBucket[];
  numberScale: NumberScale;
  title?: string;
}

type SectorSortKey = "label" | "weightPct" | "invested" | "liveValue" | "dayChangePct" | "pnl" | "pnlPct";

function perfColor(val: number | null): string {
  if (val === null) return "text-slate-400 dark:text-[#A0AEC0]";
  if (val > 0) return "text-emerald-600 dark:text-[#20C997]";
  if (val < 0) return "text-red-600 dark:text-[#F06575]";
  return "text-slate-600 dark:text-[#A0AEC0]";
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
  title = "Sector Exposure & Returns",
}: SectorDonutProps) {
  const [sortKey, setSortKey] = useState<SectorSortKey>("weightPct");
  const [sortAsc, setSortAsc] = useState(false);

  const colorByLabel = useMemo(() => {
    const map = new Map<string, string>();
    exposure.forEach((b, idx) => {
      map.set(b.label, PALETTE[idx % PALETTE.length] ?? "#8585F5");
    });
    return map;
  }, [exposure]);

  const sortedRows = useMemo(() => {
    const copy = [...exposure];
    copy.sort((a, b) => {
      if (sortKey === "label") {
        return sortAsc ? a.label.localeCompare(b.label) : b.label.localeCompare(a.label);
      }
      const av = a[sortKey] ?? Number.NEGATIVE_INFINITY;
      const bv = b[sortKey] ?? Number.NEGATIVE_INFINITY;
      return sortAsc ? av - bv : bv - av;
    });
    return copy;
  }, [exposure, sortKey, sortAsc]);

  if (exposure.length === 0) {
    return (
      <div className="saas-card p-5 text-xs text-slate-500 dark:text-[#A0AEC0]">
        <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">{title}</div>
        <div className="mt-3">n/a (import holdings on Portfolio to view sector weights and returns)</div>
      </div>
    );
  }

  const handleSort = (key: SectorSortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === "label");
    }
  };

  const sortHeader = (label: string, key: SectorSortKey, alignRight = true) => (
    <th className={`px-3 py-2 ${alignRight ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={() => handleSort(key)}
        className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider hover:text-[#8585F5]"
      >
        <span>{label}</span>
        {sortKey === key ? <span>{sortAsc ? "▲" : "▼"}</span> : null}
      </button>
    </th>
  );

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
    cutout: "64%",
    plugins: {
      legend: { display: false },
    },
  };

  return (
    <div className="saas-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
          {title}
        </div>
        <span className="text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0]">
          {exposure.length} sectors · click column headers to sort
        </span>
      </div>

      <div className="mt-4 grid items-center gap-6 lg:grid-cols-[200px_1fr]">
        <div className="mx-auto flex h-44 w-44 items-center justify-center">
          {canRenderCanvas() ? (
            <Doughnut data={data} options={options} />
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-[#A0AEC0]">Chart preview</span>
          )}
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#263149]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                {sortHeader("Sector", "label", false)}
                {sortHeader("Wt %", "weightPct")}
                {sortHeader("Invested", "invested")}
                {sortHeader("Value", "liveValue")}
                {sortHeader("1D %", "dayChangePct")}
                {sortHeader("Total P&L", "pnl")}
                {sortHeader("Return %", "pnlPct")}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
              {sortedRows.map((bucket) => (
                <tr
                  key={bucket.label}
                  className="transition-colors hover:bg-slate-50 dark:hover:bg-[#182238]/60"
                >
                  <td className="px-3 py-2 font-medium text-slate-900 dark:text-[#E8EDF5]">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: colorByLabel.get(bucket.label) ?? "#8585F5" }}
                      />
                      <span className="truncate">{bucket.label}</span>
                      <span className="text-[10px] font-normal text-slate-400 dark:text-[#A0AEC0]">
                        ({bucket.count})
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                    {bucket.weightPct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-2 text-right font-normal text-slate-600 dark:text-[#A0AEC0] num-tabular">
                    {formatInr(bucket.invested, numberScale)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                    {formatInr(bucket.liveValue, numberScale)}
                  </td>
                  <td className={`px-3 py-2 text-right font-semibold num-tabular ${perfColor(bucket.dayChangePct)}`}>
                    {formatSignedPct(bucket.dayChangePct)}
                  </td>
                  <td className={`px-3 py-2 text-right font-semibold num-tabular ${perfColor(bucket.pnl)}`}>
                    {formatInr(bucket.pnl, numberScale)}
                  </td>
                  <td className={`px-3 py-2 text-right font-semibold num-tabular ${perfColor(bucket.pnlPct)}`}>
                    {formatSignedPct(bucket.pnlPct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
