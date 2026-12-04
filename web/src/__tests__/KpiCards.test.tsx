import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KpiCards } from "../components/KpiCards";
import type { PortfolioSummary } from "../lib/analytics/portfolio";

function makeSummary(overrides: Partial<PortfolioSummary> = {}): PortfolioSummary {
  return {
    holdingsCount: 5,
    pricedCount: 5,
    unpricedTickers: [],
    totalInvested: 1_000_000,
    totalValue: 1_250_000,
    totalPnl: 250_000,
    totalPnlPct: 25.0,
    dayChangeValue: 15_000,
    dayChangePct: 1.21,
    portfolioXirrPct: 18.4,
    portfolioXirrReason: null,
    top5ConcentrationPct: 100,
    hhi: 2200,
    sectorExposure: [],
    marketCapExposure: [],
    topGainers: [],
    topLosers: [],
    ...overrides,
  };
}

describe("KpiCards", () => {
  it("applies positive emerald styling to daily cards when portfolio day change > 0", () => {
    render(<KpiCards summary={makeSummary({ dayChangeValue: 15_000, dayChangePct: 1.21 })} numberScale="crore" />);

    const valueCard = screen.getByText("Portfolio Value").closest("[data-sentiment]");
    const dayCard = screen.getByText("Day Change").closest("[data-sentiment]");
    const investedCard = screen.getByText("Invested Capital").closest("[data-sentiment]");
    const concCard = screen.getByText("Concentration").closest("[data-sentiment]");

    expect(valueCard).toHaveAttribute("data-sentiment", "positive");
    expect(valueCard?.className).toContain("dark:bg-[#10251F]");
    expect(dayCard).toHaveAttribute("data-sentiment", "positive");
    expect(screen.getByText("+1.21%").className).toContain("dark:text-[#20C997]");
    expect(investedCard).toHaveAttribute("data-sentiment", "neutral");
    expect(concCard).toHaveAttribute("data-sentiment", "neutral");
  });

  it("uses daily change rather than cumulative P&L/XIRR when day change is negative", () => {
    render(
      <KpiCards
        summary={makeSummary({
          totalPnl: 250_000,
          totalPnlPct: 25.0,
          portfolioXirrPct: 18.4,
          dayChangeValue: -12_000,
          dayChangePct: -0.95,
        })}
        numberScale="crore"
      />,
    );

    const valueCard = screen.getByText("Portfolio Value").closest("[data-sentiment]");
    const dayCard = screen.getByText("Day Change").closest("[data-sentiment]");
    const pnlCard = screen.getByText("Total P&L").closest("[data-sentiment]");
    const xirrCard = screen.getByText("Portfolio XIRR").closest("[data-sentiment]");

    expect(valueCard).toHaveAttribute("data-sentiment", "negative");
    expect(valueCard?.className).toContain("dark:bg-[#29151E]");
    expect(dayCard).toHaveAttribute("data-sentiment", "negative");
    expect(dayCard?.className).toContain("dark:border-[#713047]");
    expect(screen.getByText("-0.95%").className).toContain("dark:text-[#F06575]");

    // Cumulative cards stay neutral Midnight Indigo rather than inferring daily performance
    expect(pnlCard).toHaveAttribute("data-sentiment", "neutral");
    expect(pnlCard?.className).toContain("dark:bg-[#10182B]");
    expect(xirrCard).toHaveAttribute("data-sentiment", "neutral");
  });

  it("keeps Midnight Indigo neutral styling when day change equals zero", () => {
    render(
      <KpiCards
        summary={makeSummary({
          dayChangeValue: 0,
          dayChangePct: 0,
        })}
        numberScale="crore"
      />,
    );

    const valueCard = screen.getByText("Portfolio Value").closest("[data-sentiment]");
    const dayCard = screen.getByText("Day Change").closest("[data-sentiment]");

    expect(valueCard).toHaveAttribute("data-sentiment", "neutral");
    expect(dayCard).toHaveAttribute("data-sentiment", "neutral");
    expect(screen.getByText("0.00%").className).toContain("dark:text-[#94A3B8]");
  });
});
