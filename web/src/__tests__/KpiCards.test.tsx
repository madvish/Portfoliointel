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
  it("renders 5 institutional Dark Navy cards without Portfolio XIRR", () => {
    render(<KpiCards summary={makeSummary({ dayChangeValue: 15_000, dayChangePct: 1.21 })} numberScale="crore" />);

    expect(screen.queryByText("Portfolio XIRR")).not.toBeInTheDocument();

    const valueCard = screen.getByText("Portfolio Value").closest(".saas-card");
    const dayCard = screen.getByText("Day Change").closest(".saas-card");

    expect(valueCard).toBeInTheDocument();
    expect(valueCard?.className).not.toContain("#10251F");
    expect(dayCard).toBeInTheDocument();
    expect(dayCard?.className).not.toContain("#10251F");
    expect(screen.getByText("+1.21%").className).toContain("dark:text-[#20C997]");
    expect(screen.getByText("+25.00%").className).toContain("dark:text-[#20C997]");
    expect(screen.getByText(/HHI: 2,200 · ~4\.5 eff\. stocks/i)).toBeInTheDocument();
    expect(screen.getByText("<1k diverse").className).toContain("dark:text-[#20C997]");
    expect(screen.getByText("1k–1.8k balanced").className).toContain("dark:text-amber-400");
    expect(screen.getByText(">2.5k concentrated").className).toContain("dark:text-[#F06575]");
  });

  it("does not tint portfolio card backgrounds red when day change is negative", () => {
    render(
      <KpiCards
        summary={makeSummary({
          dayChangeValue: -12_000,
          dayChangePct: -0.95,
        })}
        numberScale="crore"
      />,
    );

    const valueCard = screen.getByText("Portfolio Value").closest(".saas-card");
    const dayCard = screen.getByText("Day Change").closest(".saas-card");

    expect(valueCard?.className).not.toContain("#29151E");
    expect(dayCard?.className).not.toContain("#29151E");
    expect(screen.getByText("-0.95%").className).toContain("dark:text-[#F06575]");
  });

  it("displays muted grey percentage text when day change equals zero", () => {
    render(
      <KpiCards
        summary={makeSummary({
          dayChangeValue: 0,
          dayChangePct: 0,
        })}
        numberScale="crore"
      />,
    );

    expect(screen.getByText("0.00%").className).toContain("dark:text-[#A0AEC0]");
  });
});
