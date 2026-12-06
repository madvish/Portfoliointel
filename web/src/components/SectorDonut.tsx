import { useMemo, useState } from "react";
import { ArcElement, Chart as ChartJS, Legend, Tooltip, type ChartOptions, type Plugin } from "chart.js";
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

function fitLabel(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 3 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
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

  const sliceLabelsPlugin = useMemo<Plugin<"doughnut">>(
    () => ({
      id: "sectorSliceLabels",
      afterDatasetsDraw(chart) {
        const meta = chart.getDatasetMeta(0);
        if (!meta?.data?.length) return;
        const { ctx, width, height } = chart;
        const isDark =
          typeof document !== "undefined" &&
          document.documentElement.classList.contains("dark");

        const labels = chart.data.labels ?? [];
        const rawVals = (chart.data.datasets[0]?.data ?? []) as number[];
        const total = rawVals.reduce((acc, v) => acc + Number(v || 0), 0);
        if (total <= 0) return;

        ctx.save();

        interface Callout {
          label: string;
          pct: number;
          isRight: boolean;
          sx: number;
          sy: number;
          mx: number;
          my: number;
          y: number;
          color: string;
        }
        const leftCallouts: Callout[] = [];
        const rightCallouts: Callout[] = [];

        meta.data.forEach((el, idx) => {
          const arc = el as unknown as {
            x: number;
            y: number;
            startAngle: number;
            endAngle: number;
            innerRadius: number;
            outerRadius: number;
          };
          const angleSpan = arc.endAngle - arc.startAngle;
          const midAngle = (arc.startAngle + arc.endAngle) / 2;
          const pct = (Number(rawVals[idx] ?? 0) / total) * 100;
          const color = PALETTE[idx % PALETTE.length] ?? "#8585F5";

          // Draw % directly inside reasonably sized slices
          if (angleSpan >= 0.28) {
            const rMid = (arc.innerRadius + arc.outerRadius) / 2;
            const tx = arc.x + Math.cos(midAngle) * rMid;
            const ty = arc.y + Math.sin(midAngle) * rMid;
            ctx.font = "600 10px Inter, system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(`${pct.toFixed(pct >= 10 ? 0 : 1)}%`, tx, ty);
          }

          // Collect callout leader labels for slices >= 3%
          if (pct >= 3.0) {
            const cos = Math.cos(midAngle);
            const sin = Math.sin(midAngle);
            const isRight = cos >= 0;
            const callout: Callout = {
              label: String(labels[idx] ?? ""),
              pct,
              isRight,
              sx: arc.x + cos * (arc.outerRadius + 2),
              sy: arc.y + sin * (arc.outerRadius + 2),
              mx: arc.x + cos * (arc.outerRadius + 12),
              my: arc.y + sin * (arc.outerRadius + 12),
              y: arc.y + sin * (arc.outerRadius + 12),
              color,
            };
            if (isRight) rightCallouts.push(callout);
            else leftCallouts.push(callout);
          }
        });

        // Spread vertical overlaps on each side independently
        const resolveOverlaps = (list: Callout[]) => {
          list.sort((a, b) => a.my - b.my);
          const minGap = 15;
          for (let i = 1; i < list.length; i += 1) {
            const prev = list[i - 1]!;
            const curr = list[i]!;
            if (curr.y - prev.y < minGap) {
              curr.y = prev.y + minGap;
            }
          }
          if (list.length > 0 && list[list.length - 1]!.y > height - 10) {
            list[list.length - 1]!.y = height - 10;
            for (let i = list.length - 2; i >= 0; i -= 1) {
              const next = list[i + 1]!;
              const curr = list[i]!;
              if (next.y - curr.y < minGap) {
                curr.y = Math.max(10, next.y - minGap);
              }
            }
          }
        };

        resolveOverlaps(leftCallouts);
        resolveOverlaps(rightCallouts);

        const drawCallouts = (list: Callout[]) => {
          ctx.font = "500 10px Inter, system-ui, sans-serif";
          ctx.textBaseline = "middle";
          for (const c of list) {
            const elbowX = c.isRight ? Math.min(width - 78, c.mx + 10) : Math.max(78, c.mx - 10);
            ctx.beginPath();
            ctx.moveTo(c.sx, c.sy);
            ctx.lineTo(c.mx, c.y);
            ctx.lineTo(elbowX, c.y);
            ctx.strokeStyle = c.color;
            ctx.lineWidth = 1.25;
            ctx.stroke();

            ctx.textAlign = c.isRight ? "left" : "right";
            ctx.fillStyle = isDark ? "#E8EDF5" : "#1E293B";
            const textX = c.isRight ? elbowX + 4 : elbowX - 4;
            const availWidth = c.isRight ? width - textX - 4 : textX - 4;
            const shortName = fitLabel(ctx, c.label, Math.max(36, availWidth - 28));
            ctx.fillText(`${shortName} ${c.pct.toFixed(0)}%`, textX, c.y);
          }
        };

        drawCallouts(leftCallouts);
        drawCallouts(rightCallouts);

        // Center label showing total sectors count
        const firstArc = meta.data[0] as unknown as { x: number; y: number };
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "700 13px Inter, system-ui, sans-serif";
        ctx.fillStyle = isDark ? "#E8EDF5" : "#0F172A";
        ctx.fillText(`${exposure.length}`, firstArc.x, firstArc.y - 6);
        ctx.font = "500 9px Inter, system-ui, sans-serif";
        ctx.fillStyle = isDark ? "#A0AEC0" : "#64748B";
        ctx.fillText(exposure.length === 1 ? "SECTOR" : "SECTORS", firstArc.x, firstArc.y + 8);

        ctx.restore();
      },
    }),
    [exposure],
  );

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

  const options: ChartOptions<"doughnut"> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "52%",
    layout: {
      padding: {
        top: 22,
        bottom: 22,
        left: 84,
        right: 84,
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label(ctx) {
            const bucket = exposure[ctx.dataIndex];
            if (!bucket) return `${ctx.label}: ${ctx.parsed}%`;
            return `${bucket.label}: ${bucket.weightPct.toFixed(1)}% (${formatInr(bucket.value, numberScale)})`;
          },
        },
      },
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

      <div className="mt-4 grid items-center gap-6 lg:grid-cols-[340px_1fr]">
        <div className="mx-auto flex h-60 w-full max-w-[340px] items-center justify-center">
          {canRenderCanvas() ? (
            <Doughnut data={data} options={options} plugins={[sliceLabelsPlugin]} />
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
