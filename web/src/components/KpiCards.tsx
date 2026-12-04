import type { PortfolioSummary } from "../lib/analytics/portfolio";
import { formatInr, formatSignedPct } from "../lib/format";
import {
  getDailySentiment,
  performanceCardClasses,
  performanceTextClass,
} from "../lib/sentimentTheme";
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
  /** Daily percentage change governing card surface styling (null keeps neutral Midnight Indigo). */
  dailyPct: number | null;
}

export function KpiCards({ summary, numberScale }: KpiCardsProps) {
  const unpricedNote =
    summary.unpricedTickers.length > 0
      ? `${summary.unpricedTickers.length} unpriced (${summary.unpricedTickers.slice(0, 3).join(", ")})`
      : undefined;

  const dailyPct = summary.dayChangePct;
  const dailyIndicatorTone = performanceTextClass(dailyPct);
  const cumulativePnlTone = performanceTextClass(summary.totalPnlPct);
  const xirrTone = performanceTextClass(summary.portfolioXirrPct);

  const cards: KpiCardDescriptor[] = [
    {
      label: "Portfolio Value",
      primaryText: formatInr(summary.totalValue, numberScale, unpricedNote),
      secondaryText: `${summary.pricedCount}/${summary.holdingsCount} priced`,
      dailyPct,
    },
    {
      label: "Invested Capital",
      primaryText: formatInr(summary.totalInvested, numberScale),
      secondaryText: `${summary.holdingsCount} holdings`,
      dailyPct: null,
    },
    {
      label: "Total P&L",
      primaryText: formatInr(summary.totalPnl, numberScale, unpricedNote ? "missing LTP" : undefined),
      primaryClass: cumulativePnlTone,
      secondaryText: formatSignedPct(summary.totalPnlPct),
      secondaryClass: `font-medium ${cumulativePnlTone}`,
      dailyPct: null,
    },
    {
      label: "Day Change",
      primaryText: formatInr(summary.dayChangeValue, numberScale, unpricedNote ? "missing LTP" : undefined),
      primaryClass: dailyIndicatorTone,
      secondaryText: formatSignedPct(dailyPct),
      secondaryClass: `font-medium ${dailyIndicatorTone}`,
      dailyPct,
    },
    {
      label: "Portfolio XIRR",
      primaryText: summary.portfolioXirrPct !== null ? `${summary.portfolioXirrPct.toFixed(2)}%` : "n/a",
      primaryClass: xirrTone,
      secondaryText: summary.portfolioXirrReason ?? "Annualized p.a.",
      secondaryTitle: summary.portfolioXirrReason ?? "Annualized return across holdings",
      dailyPct: null,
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
      dailyPct: null,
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
          data-sentiment={getDailySentiment(card.dailyPct)}
          className={`${performanceCardClasses(card.dailyPct)} p-4`}
        >
          <div className="saas-eyebrow">
            {card.label}
          </div>
          <div
            className={`mt-1.5 font-mono text-base font-semibold num-tabular ${
              card.primaryClass ?? "text-slate-900 dark:text-white"
            }`}
          >
            {card.primaryText}
          </div>
          <div
            title={card.secondaryTitle}
            className={`mt-1 truncate font-mono text-[11px] num-tabular ${
              card.secondaryClass ?? "text-slate-500 dark:text-[#94A3B8]"
            }`}
          >
            {card.secondaryText}
          </div>
        </div>
      ))}
    </section>
  );
}
