import { describe, expect, it } from "vitest";
import { exportHoldingsCsv, generateSampleHoldingsCsv, parseHoldingsCsv } from "../lib/csv/holdingsCsv";

describe("parseHoldingsCsv", () => {
  it("parses standard quantity CSV and validates sample CSV cleanly", () => {
    const csv = generateSampleHoldingsCsv();
    const res = parseHoldingsCsv(csv);
    expect(res.mode).toBe("quantity");
    expect(res.errorCount).toBe(0);
    expect(res.validHoldings).toHaveLength(4);
    expect(res.validHoldings[0]?.ticker).toBe("TCS");
    expect(res.validHoldings[0]?.quantity).toBe(10);
    expect(res.validHoldings[0]?.buyDate).toBe("2024-06-15");
  });

  it("parses allocation-style CSV (Name,Avg. Price,%) and derives quantities", () => {
    const csv = [
      "Name,Avg. Price,",
      "TCS ,3500.00,40.00%",
      "SRF ,2000.00,60.00%",
    ].join("\n");

    const res = parseHoldingsCsv(csv, { portfolioCapital: 1_000_000 });
    expect(res.mode).toBe("allocation");
    expect(res.errorCount).toBe(0);
    expect(res.validHoldings).toHaveLength(2);
    // 40% of 10L = 400,000 / 3500
    expect(res.validHoldings[0]?.quantity).toBeCloseTo(400_000 / 3500, 3);
    expect(res.validHoldings[1]?.sector).toBe("Chemicals");
  });

  it("reports row-level validation errors for invalid rows", () => {
    const csv = [
      "ticker,quantity,avg_cost,buy_date",
      "INFY,-5,1500,bad-date",
    ].join("\n");
    const res = parseHoldingsCsv(csv);
    expect(res.errorCount).toBe(1);
    expect(res.validHoldings).toHaveLength(0);
    expect(res.rows[0]?.errors).toContain("Quantity must be > 0");
    expect(res.rows[0]?.errors).toContain("Buy date must be YYYY-MM-DD");
  });

  it("round-trips exported CSV", () => {
    const sample = parseHoldingsCsv(generateSampleHoldingsCsv()).validHoldings;
    const exported = exportHoldingsCsv(sample);
    const reparsed = parseHoldingsCsv(exported);
    expect(reparsed.errorCount).toBe(0);
    expect(reparsed.validHoldings).toHaveLength(sample.length);
  });

  it("preserves explicit CSV sectors (including Sector Name headers) over prices.json defaults", () => {
    const csv = [
      "Symbol,Qty,Avg Price,Sector Name",
      "BEL.NS,10,400,Defence & Aerospace",
      "NTPC,20,300,Power Generation",
    ].join("\n");
    const res = parseHoldingsCsv(csv, {
      prices: {
        BEL: {
          ticker: "BEL",
          symbol: "BEL.NS",
          sector: "Industrials",
          ltp: 420,
          day_change_pct: 1,
          high_52w: 450,
          low_52w: 350,
          history_1y: [],
          source: "yfinance",
          as_of: "2026-12-04T15:30:00+05:30",
          freshness: "fresh",
        },
      },
    });
    expect(res.errorCount).toBe(0);
    expect(res.validHoldings[0]?.ticker).toBe("BEL");
    expect(res.validHoldings[0]?.sector).toBe("Defence & Aerospace");
    expect(res.validHoldings[1]?.sector).toBe("Power Generation");
  });
});
