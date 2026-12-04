import type { PortfolioSummary } from "../lib/analytics/portfolio";
import { formatInr, formatSignedPct } from "../lib/format";
import type { NumberScale } from "../types/portfolio";

interface KpiCardsProps {
  summary: PortfolioSummary;
  numberScale: NumberScale;
}

function pnlTone(val: number | null): string {
  if (val === null) return "text-slate-500 dark:text-[#94A3B8]";
  return val >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
}

export function KpiCards({ summary, numberScale }: KpiCardsProps) {
  const unpricedNote =
    summary.unpricedTickers.length > 0
      ? `${summary.unpricedTickers.length} unpriced (${summary.unpricedTickers.slice(0, 3).join(", ")})`
      : undefined;

  return (
    <section
      aria-label="Portfolio key performance indicators"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
    >
      <div className="saas-card p-4">
        <div className="saas-eyebrow">
          Portfolio Value
        </div>
        <div className="mt-1.5 font-mono text-base font-semibold text-slate-900 dark:text-white num-tabular">
          {formatInr(summary.totalValue, numberScale, unpricedNote)}
        </div>
        <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] num-tabular">
          {summary.pricedCount}/{summary.holdingsCount} priced
        </div>
      </div>

      <div className="saas-card p-4">
        <div className="saas-eyebrow">
          Invested Capital
        </div>
        <div className="mt-1.5 font-mono text-base font-semibold text-slate-900 dark:text-white num-tabular">
          {formatInr(summary.totalInvested, numberScale)}
        </div>
        <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] num-tabular">
          {summary.holdingsCount} holdings
        </div>
      </div>

      <div className="saas-card p-4">
        <div className="saas-eyebrow">
          Total P&amp;L
        </div>
        <div className={`mt-1.5 font-mono text-base font-semibold num-tabular ${pnlTone(summary.totalPnl)}`}>
          {formatInr(summary.totalPnl, numberScale, unpricedNote ? "missing LTP" : undefined)}
        </div>
        <div className={`mt-1 font-mono text-[11px] font-medium num-tabular ${pnlTone(summary.totalPnlPct)}`}>
          {formatSignedPct(summary.totalPnlPct)}
        </div>
      </div>

      <div className="saas-card p-4">
        <div className="saas-eyebrow">
          Day Change
        </div>
        <div className={`mt-1.5 font-mono text-base font-semibold num-tabular ${pnlTone(summary.dayChangeValue)}`}>
          {formatInr(summary.dayChangeValue, numberScale, unpricedNote ? "missing LTP" : undefined)}
        </div>
        <div className={`mt-1 font-mono text-[11px] font-medium num-tabular ${pnlTone(summary.dayChangePct)}`}>
          {formatSignedPct(summary.dayChangePct)}
        </div>
      </div>

      <div className="saas-card p-4">
        <div className="saas-eyebrow">
          Portfolio XIRR
        </div>
        <div className={`mt-1.5 font-mono text-base font-semibold num-tabular ${pnlTone(summary.portfolioXirrPct)}`}>
          {summary.portfolioXirrPct !== null ? `${summary.portfolioXirrPct.toFixed(2)}%` : "n/a"}
        </div>
        <div
          title={summary.portfolioXirrReason ?? "Annualized return across holdings"}
          className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]"
        >
          {summary.portfolioXirrReason ?? "Annualized p.a."}
        </div>
      </div>

      <div className="saas-card p-4">
        <div className="saas-eyebrow">
          Concentration
        </div>
        <div className="mt-1.5 font-mono text-base font-semibold text-slate-900 dark:text-white num-tabular">
          {summary.top5ConcentrationPct !== null
            ? `Top 5: ${summary.top5ConcentrationPct.toFixed(1)}%`
            : "n/a"}
        </div>
        <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] num-tabular">
          {summary.hhi !== null ? `HHI: ${Math.round(summary.hhi).toLocaleString("en-IN")}` : "HHI: n/a"}
        </div>
      </div>
    </section>
  );
}
