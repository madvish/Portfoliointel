import type { PortfolioSummary } from "../lib/analytics/portfolio";
import { formatInr, formatSignedPct } from "../lib/format";
import { performanceTextClass } from "../lib/sentimentTheme";
import type { NumberScale } from "../types/portfolio";

interface KpiCardsProps {
  summary: PortfolioSummary;
  numberScale: NumberScale;
}

interface KpiCardDescriptor {
  label: string;
  primaryText: string;
  primaryClass?: string;
  secondaryText: string;
  secondaryClass?: string;
  secondaryTitle?: string;
}

export function KpiCards({ summary, numberScale }: KpiCardsProps) {
  const unpricedNote =
    summary.unpricedTickers.length > 0
      ? `${summary.unpricedTickers.length} unpriced (${summary.unpricedTickers.slice(0, 3).join(", ")})`
      : undefined;

  const dayTone = performanceTextClass(summary.dayChangePct);
  const pnlTone = performanceTextClass(summary.totalPnlPct ?? summary.totalPnl);
  const xirrTone = performanceTextClass(summary.portfolioXirrPct);

  const cards: KpiCardDescriptor[] = [
    {
      label: "Portfolio Value",
      primaryText: formatInr(summary.totalValue, numberScale, unpricedNote),
      secondaryText: `${summary.pricedCount}/${summary.holdingsCount} priced`,
    },
    {
      label: "Invested Capital",
      primaryText: formatInr(summary.totalInvested, numberScale),
      secondaryText: `${summary.holdingsCount} holdings`,
    },
    {
      label: "Total P&L",
      primaryText: formatInr(summary.totalPnl, numberScale, unpricedNote ? "missing LTP" : undefined),
      primaryClass: pnlTone,
      secondaryText: formatSignedPct(summary.totalPnlPct),
      secondaryClass: `font-medium ${pnlTone}`,
    },
    {
      label: "Day Change",
      primaryText: formatInr(summary.dayChangeValue, numberScale, unpricedNote ? "missing LTP" : undefined),
      primaryClass: dayTone,
      secondaryText: formatSignedPct(summary.dayChangePct),
      secondaryClass: `font-medium ${dayTone}`,
    },
    {
      label: "Portfolio XIRR",
      primaryText: summary.portfolioXirrPct !== null ? `${summary.portfolioXirrPct.toFixed(2)}%` : "n/a",
      primaryClass: xirrTone,
      secondaryText: summary.portfolioXirrReason ?? "Annualized p.a.",
      secondaryTitle: summary.portfolioXirrReason ?? "Annualized return across holdings",
    },
    {
      label: "Concentration",
      primaryText:
        summary.top5ConcentrationPct !== null
          ? `Top 5: ${summary.top5ConcentrationPct.toFixed(1)}%`
          : "n/a",
      secondaryText:
        summary.hhi !== null
          ? `HHI: ${Math.round(summary.hhi).toLocaleString("en-IN")}`
          : "HHI: n/a",
    },
  ];

  return (
    <section
      aria-label="Portfolio key performance indicators"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
    >
      {cards.map((card) => (
        <div
          key={card.label}
          className="saas-card p-4"
        >
          <div className="saas-eyebrow">
            {card.label}
          </div>
          <div
            className={`mt-1.5 text-base font-semibold num-tabular ${
              card.primaryClass ?? "text-slate-900 dark:text-[#E8EDF5]"
            }`}
          >
            {card.primaryText}
          </div>
          <div
            title={card.secondaryTitle}
            className={`mt-1 truncate text-[11px] font-normal num-tabular ${
              card.secondaryClass ?? "text-slate-500 dark:text-[#A0AEC0]"
            }`}
          >
            {card.secondaryText}
          </div>
        </div>
      ))}
    </section>
  );
}
