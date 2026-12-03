import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ForecastPanel } from "../components/ForecastPanel";
import type { TickerForecast } from "../types/data";

describe("ForecastPanel", () => {
  it("renders Tier 3 low-confidence badge, implied upside, and explicit n/a for missing fields", () => {
    const forecast: TickerForecast = {
      ticker: "BEL",
      tier: "T3",
      confidence_label: "model-generated, low confidence",
      implied_upside_pct: 15.5,
      estimates: [
        {
          fiscal_year: "FY27E",
          revenue: 25000,
          ebitda: null,
          pat: 4500,
          eps: 6.2,
          target_price: 462,
          note: "Mean-reverted toward Industrials median",
        },
      ],
      source: "trailing-3y-cagr-mean-reversion",
      as_of: new Date().toISOString(),
      freshness: "fresh",
    };

    render(<ForecastPanel forecast={forecast} ltp={400} />);
    expect(screen.getByText(/T3 · model-generated, low confidence/i)).toBeInTheDocument();
    expect(screen.getByText("+15.50%")).toBeInTheDocument();
    expect(screen.getByText("FY27E")).toBeInTheDocument();
    expect(screen.getByText("n/a")).toBeInTheDocument();
  });

  it("renders explicit n/a reason when forecast estimates are unavailable", () => {
    const emptyForecast: TickerForecast = {
      ticker: "NOFUND",
      tier: "n/a",
      confidence_label: "unavailable",
      implied_upside_pct: null,
      estimates: [],
      source: "yfinance-trailing-cagr",
      as_of: new Date().toISOString(),
      freshness: "error",
      reason: "Insufficient trailing financial statements",
    };

    render(<ForecastPanel forecast={emptyForecast} ltp={null} />);
    expect(screen.getByText(/Insufficient trailing financial statements/i)).toBeInTheDocument();
  });
});
