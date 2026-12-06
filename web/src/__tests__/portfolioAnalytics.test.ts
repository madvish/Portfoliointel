import { describe, expect, it } from "vitest";
import { analyzePortfolio } from "../lib/analytics/portfolio";
import { computeXirr } from "../lib/analytics/xirr";
import type { PriceItem } from "../types/data";
import type { Holding } from "../types/portfolio";

function makePrice(ticker: string, ltp: number, dayChangePct: number): PriceItem {
  return {
    ticker,
    symbol: `${ticker}.NS`,
    ltp,
    day_change_pct: dayChangePct,
    high_52w: ltp * 1.1,
    low_52w: ltp * 0.8,
    history_1y: [],
    source: "yfinance",
    as_of: "2026-12-03T15:30:00+05:30",
    freshness: "fresh",
  };
}

describe("computeXirr", () => {
  it("computes exact annualized return for a 1-year holding", () => {
    const irr = computeXirr([
      { date: new Date("2025-12-03T00:00:00Z"), amount: -100_000 },
      { date: new Date("2026-12-03T00:00:00Z"), amount: 120_000 },
    ]);
    expect(irr).not.toBeNull();
    expect(irr! * 100).toBeCloseTo(20.0, 1);
  });

  it("returns null if cashflows lack both signs", () => {
    expect(
      computeXirr([
        { date: new Date("2025-01-01"), amount: -1000 },
        { date: new Date("2026-01-01"), amount: -2000 },
      ]),
    ).toBeNull();
  });
});

describe("analyzePortfolio", () => {
  it("computes weights, P&L, day change, HHI, top-5 concentration, and XIRR", () => {
    const holdings: Holding[] = [
      {
        ticker: "TCS",
        sector: "IT Services",
        marketCapBucket: "Large",
        quantity: 10,
        avgCost: 3000,
        buyDate: "2025-12-03",
      },
      {
        ticker: "SRF",
        sector: "Chemicals",
        marketCapBucket: "Large",
        quantity: 20,
        avgCost: 2000,
        buyDate: "2025-12-03",
      },
    ];

    const prices: Record<string, PriceItem> = {
      TCS: makePrice("TCS", 4000, 2.0), // value = 40,000
      SRF: makePrice("SRF", 3000, -1.0), // value = 60,000
    };

    const { rows, summary } = analyzePortfolio(
      holdings,
      prices,
      "2026-12-03T15:30:00+05:30",
    );

    expect(summary.totalInvested).toBe(70_000);
    expect(summary.totalValue).toBe(100_000);
    expect(summary.totalPnl).toBe(30_000);
    expect(summary.top5ConcentrationPct).toBeCloseTo(100, 5);
    expect(summary.hhi).toBeCloseTo(40 * 40 + 60 * 60, 2); // 5200
    expect(summary.portfolioXirrPct).not.toBeNull();
    expect(summary.sectorExposure).toHaveLength(2);
    // Chemicals: SRF value 60k on 40k invested -> +50% return, -1.0% 1D
    expect(summary.sectorExposure[0]?.label).toBe("Chemicals");
    expect(summary.sectorExposure[0]?.invested).toBe(40_000);
    expect(summary.sectorExposure[0]?.pnl).toBe(20_000);
    expect(summary.sectorExposure[0]?.pnlPct).toBeCloseTo(50, 2);
    expect(summary.sectorExposure[0]?.dayChangePct).toBeCloseTo(-1.0, 2);
    // IT Services: TCS value 40k on 30k invested -> +33.33% return, +2.0% 1D
    expect(summary.sectorExposure[1]?.label).toBe("IT Services");
    expect(summary.sectorExposure[1]?.pnlPct).toBeCloseTo(33.33, 2);
    expect(summary.sectorExposure[1]?.dayChangePct).toBeCloseTo(2.0, 2);
    expect(rows[0]?.weightPct).toBeCloseTo(40, 2);
    expect(rows[1]?.weightPct).toBeCloseTo(60, 2);
  });

  it("handles missing prices and missing buy dates explicitly without fabricating", () => {
    const holdings: Holding[] = [
      { ticker: "UNKNOWN", sector: "Chemicals", quantity: 10, avgCost: 500 },
    ];
    const { rows, summary } = analyzePortfolio(holdings, {});
    expect(summary.totalValue).toBeNull();
    expect(summary.portfolioXirrPct).toBeNull();
    expect(summary.portfolioXirrReason).toContain("Missing prices");
    expect(rows[0]?.xirrReason).toBe("Buy date missing");
    expect(rows[0]?.priceReason).toContain("not in prices.json");
  });

  it("prefers holding CSV sector over prices.json sector", () => {
    const { rows, summary } = analyzePortfolio(
      [{ ticker: "BEL", sector: "Defence", quantity: 10, avgCost: 300 }],
      { BEL: { ...makePrice("BEL", 420, 1.0), sector: "Industrials" } },
    );
    expect(rows[0]?.sector).toBe("Defence");
    expect(summary.sectorExposure[0]?.label).toBe("Defence");
  });
});
