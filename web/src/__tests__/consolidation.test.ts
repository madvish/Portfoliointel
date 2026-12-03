import { describe, expect, it } from "vitest";
import {
  buildConsolidationAnalysis,
  exportConsolidationCsv,
  suggestDecisionsByConviction,
} from "../lib/analytics/consolidation";
import { analyzePortfolio } from "../lib/analytics/portfolio";
import { DEFAULT_CONVICTION_WEIGHTS } from "../lib/storage/research";
import type { DailyClosePoint, PriceItem, TickerForecast } from "../types/data";
import type { Holding } from "../types/portfolio";

function makeSeries(closes: number[]): DailyClosePoint[] {
  const start = Date.parse("2026-01-01T00:00:00Z");
  return closes.map((close, idx) => ({
    date: new Date(start + idx * 86_400_000).toISOString().slice(0, 10),
    close,
  }));
}

describe("consolidation analytics", () => {
  it("ranks by conviction, re-normalizes post-weights, compares HHI & return, and flags >0.8 pairs", () => {
    const holdings: Holding[] = [
      { ticker: "HIGH", sector: "Industrials", quantity: 10, avgCost: 100 },
      { ticker: "TWIN", sector: "Industrials", quantity: 10, avgCost: 100 },
      { ticker: "LOW", sector: "Energy", quantity: 10, avgCost: 100 },
    ];

    const baseCloses = Array.from({ length: 130 }, (_, i) => 100 + i * 0.4);
    const prices: Record<string, PriceItem> = {
      HIGH: {
        ticker: "HIGH",
        symbol: "HIGH.NS",
        ltp: 150,
        day_change_pct: 1.0,
        high_52w: 160,
        low_52w: 90,
        avg_turnover_cr_20d: 400,
        history_1y: makeSeries(baseCloses),
        source: "yfinance",
        as_of: "2026-12-03T15:30:00+05:30",
        freshness: "fresh",
      },
      TWIN: {
        ticker: "TWIN",
        symbol: "TWIN.NS",
        ltp: 150,
        day_change_pct: 1.0,
        high_52w: 160,
        low_52w: 90,
        avg_turnover_cr_20d: 300,
        history_1y: makeSeries(baseCloses.map((c) => c * 1.1)),
        source: "yfinance",
        as_of: "2026-12-03T15:30:00+05:30",
        freshness: "fresh",
      },
      LOW: {
        ticker: "LOW",
        symbol: "LOW.NS",
        ltp: 150,
        day_change_pct: -0.5,
        high_52w: 170,
        low_52w: 120,
        avg_turnover_cr_20d: 20,
        history_1y: makeSeries(Array.from({ length: 130 }, (_, i) => 160 - i * 0.1)),
        source: "yfinance",
        as_of: "2026-12-03T15:30:00+05:30",
        freshness: "fresh",
      },
    };

    const forecasts: Record<string, TickerForecast> = {
      HIGH: {
        ticker: "HIGH",
        tier: "T1",
        confidence_label: "manual-model",
        implied_upside_pct: 35,
        estimates: [
          { fiscal_year: "FY27E", revenue: 1000, ebitda: null, pat: null, eps: 10, target_price: null },
          { fiscal_year: "FY28E", revenue: 1300, ebitda: null, pat: null, eps: 14, target_price: 202.5 },
        ],
        source: "manual",
        as_of: "2026-12-03T15:30:00+05:30",
        freshness: "fresh",
      },
      TWIN: {
        ticker: "TWIN",
        tier: "T2",
        confidence_label: "consensus",
        implied_upside_pct: 20,
        estimates: [
          { fiscal_year: "FY27E", revenue: 1000, ebitda: null, pat: null, eps: 10, target_price: null },
          { fiscal_year: "FY28E", revenue: 1100, ebitda: null, pat: null, eps: 11, target_price: 180 },
        ],
        source: "consensus",
        as_of: "2026-12-03T15:30:00+05:30",
        freshness: "fresh",
      },
      LOW: {
        ticker: "LOW",
        tier: "T3",
        confidence_label: "model-generated, low confidence",
        implied_upside_pct: -5,
        estimates: [],
        source: "t3",
        as_of: "2026-12-03T15:30:00+05:30",
        freshness: "fresh",
      },
    };

    const { rows: enrichedRows } = analyzePortfolio(holdings, prices);
    const analysis = buildConsolidationAnalysis({
      enrichedRows,
      prices,
      forecasts,
      articles: [],
      macro: null,
      factorMap: null,
      factorOverrides: {},
      convictionWeights: DEFAULT_CONVICTION_WEIGHTS,
      decisions: { HIGH: "keep", TWIN: "trim", LOW: "exit" },
    });

    expect(analysis.rows[0]?.ticker).toBe("HIGH");
    expect(analysis.before.holdingsCount).toBe(3);
    expect(analysis.after.holdingsCount).toBe(2);
    // HIGH weight 1.0, TWIN weight 0.5 -> 66.67% and 33.33%
    const highRow = analysis.rows.find((r) => r.ticker === "HIGH");
    const twinRow = analysis.rows.find((r) => r.ticker === "TWIN");
    const lowRow = analysis.rows.find((r) => r.ticker === "LOW");
    expect(highRow?.postWeightPct).toBeCloseTo(66.67, 1);
    expect(twinRow?.postWeightPct).toBeCloseTo(33.33, 1);
    expect(lowRow?.postWeightPct).toBe(0);

    expect(analysis.after.hhi!).toBeGreaterThan(analysis.before.hhi!);
    expect(analysis.after.weighted3yImpliedReturnPct!).toBeGreaterThan(
      analysis.before.weighted3yImpliedReturnPct!,
    );
    expect(analysis.redundantPairs.some((p) => p.a === "HIGH" && p.b === "TWIN" && p.bothActive)).toBe(
      true,
    );

    const suggested = suggestDecisionsByConviction(analysis.rows, 2);
    expect(suggested.HIGH).toBe("keep");
    expect(suggested.LOW).toBe("exit");

    const csv = exportConsolidationCsv(analysis.rows);
    expect(csv).toContain("ticker,sector,conviction_score");
    expect(csv).toContain("HIGH,Industrials");
  });
});
