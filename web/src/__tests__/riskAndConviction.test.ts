import { describe, expect, it } from "vitest";
import { scoreStockConviction } from "../lib/analytics/conviction";
import { computePortfolioFactorExposure } from "../lib/analytics/factors";
import {
  computeBetaVsNifty,
  computeCorrelationMatrix,
  computeMomentum6m,
} from "../lib/analytics/risk";
import type {
  DailyClosePoint,
  FactorMapPayload,
  MacroPayload,
  PriceItem,
  TickerForecast,
} from "../types/data";
import type { EnrichedHolding } from "../lib/analytics/portfolio";

function buildSeries(closes: number[]): DailyClosePoint[] {
  const start = Date.parse("2026-01-01T00:00:00Z");
  return closes.map((close, idx) => ({
    date: new Date(start + idx * 86_400_000).toISOString().slice(0, 10),
    close,
  }));
}

describe("risk analytics (beta, correlation, 6M momentum)", () => {
  it("computes beta vs Nifty and flags highly correlated pairs (>0.8)", () => {
    const niftyCloses = Array.from({ length: 40 }, (_, i) => 20000 * Math.pow(1 + (i % 2 === 0 ? 0.01 : -0.005), i % 5 + 1));
    // Build correlated stock A (same direction) and stock B (near-identical to A)
    const stockACloses = niftyCloses.map((v, i) => 100 + (v - 20000) * 0.05 + (i % 3 === 0 ? 0.5 : 0));
    const stockBCloses = stockACloses.map((v) => v * 2.0);

    const niftyHist = buildSeries(niftyCloses);
    const priceA: PriceItem = {
      ticker: "A",
      symbol: "A.NS",
      ltp: stockACloses[stockACloses.length - 1] ?? 100,
      day_change_pct: 1,
      high_52w: 150,
      low_52w: 90,
      avg_turnover_cr_20d: 120,
      history_1y: buildSeries(stockACloses),
      source: "yfinance",
      as_of: "2026-12-03T15:30:00+05:30",
      freshness: "fresh",
    };
    const priceB: PriceItem = {
      ...priceA,
      ticker: "B",
      symbol: "B.NS",
      history_1y: buildSeries(stockBCloses),
    };

    const betaRes = computeBetaVsNifty(priceA.history_1y, niftyHist);
    expect(betaRes.beta).not.toBeNull();
    expect(betaRes.points).toBe(39);

    const corrRes = computeCorrelationMatrix(["A", "B"], { A: priceA, B: priceB });
    expect(corrRes.matrix.A?.B).toBeCloseTo(1.0, 2);
    expect(corrRes.highPairs).toHaveLength(1);
    expect(corrRes.highPairs[0]).toMatchObject({ a: "A", b: "B" });
  });

  it("computes 6M momentum when sufficient history exists", () => {
    const closes = Array.from({ length: 130 }, (_, i) => (i === 0 ? 100 : 100 + i * 0.2));
    const mom = computeMomentum6m(buildSeries(closes));
    expect(mom).not.toBeNull();
    expect(mom!).toBeGreaterThan(20);
  });
});

describe("conviction and factor exposure", () => {
  it("scores conviction 0-100 with transparent component breakdown", () => {
    const history = buildSeries(Array.from({ length: 130 }, (_, i) => 100 + i * 0.1));
    const priceItem: PriceItem = {
      ticker: "BEL",
      symbol: "BEL.NS",
      ltp: 105,
      day_change_pct: 1.2,
      high_52w: 120,
      low_52w: 85,
      avg_turnover_cr_20d: 300,
      history_1y: history,
      source: "yfinance",
      as_of: "2026-12-03T15:30:00+05:30",
      freshness: "fresh",
    };
    const forecast: TickerForecast = {
      ticker: "BEL",
      tier: "T2",
      confidence_label: "consensus",
      implied_upside_pct: 25,
      estimates: [
        { fiscal_year: "FY27E", revenue: 1000, ebitda: null, pat: null, eps: 10, target_price: null },
        { fiscal_year: "FY28E", revenue: 1200, ebitda: null, pat: null, eps: 12.5, target_price: 131.25 },
      ],
      source: "yfinance-consensus",
      as_of: "2026-12-03T15:30:00+05:30",
      freshness: "fresh",
    };

    const res = scoreStockConviction({
      ticker: "BEL",
      priceItem,
      forecast,
      articles: [
        {
          id: "n1",
          title: "BEL wins order",
          url: "https://e/1",
          published_at: new Date().toISOString(),
          tickers: ["BEL"],
          event_type: "order_win",
          sentiment: 0.5,
          source: "ET",
          as_of: new Date().toISOString(),
          freshness: "fresh",
        },
      ],
    });

    expect(res.totalScore).toBeGreaterThan(60);
    expect(res.totalScore).toBeLessThanOrEqual(100);
    expect(res.components).toHaveLength(6);
  });

  it("computes portfolio net factor exposure vs macro move", () => {
    const rows = [
      {
        ticker: "ONGC",
        sector: "Energy",
        weightPct: 50,
      },
      {
        ticker: "HCLTECH",
        sector: "IT Services",
        weightPct: 50,
      },
    ] as unknown as EnrichedHolding[];

    const factorMap: FactorMapPayload = {
      source: "test",
      as_of: "2026-12-03T15:30:00+05:30",
      freshness: "fresh",
      factors: [{ key: "crude", label: "Brent Crude", macro_symbol: "BZ=F" }],
      sector_defaults: {},
      tickers: {
        ONGC: { crude: 0.8 },
        HCLTECH: { crude: 0.0 },
      },
    };
    const macro: MacroPayload = {
      source: "test",
      as_of: "2026-12-03T15:30:00+05:30",
      freshness: "fresh",
      series: {
        "BZ=F": {
          symbol: "BZ=F",
          label: "Brent Crude",
          last: 75,
          change_1d_pct: 2.0,
          change_1m_pct: 1,
          change_1y_pct: -5,
          sparkline: [],
          source: "yfinance",
          as_of: "2026-12-03T15:30:00+05:30",
          freshness: "fresh",
        },
      },
    };

    const exp = computePortfolioFactorExposure(rows, factorMap, macro);
    expect(exp[0]?.netExposure).toBeCloseTo(0.4, 2);
    expect(exp[0]?.estimatedPortfolioImpactPct).toBeCloseTo(0.8, 2);
  });
});
