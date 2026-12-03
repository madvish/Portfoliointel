import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MacroStrip } from "../components/MacroStrip";
import type { MacroPayload } from "../types/data";

describe("MacroStrip", () => {
  it("renders macro items and flags missing values explicitly", () => {
    const payload: MacroPayload = {
      source: "yfinance",
      as_of: new Date().toISOString(),
      freshness: "fresh",
      series: {
        "^NSEI": {
          symbol: "^NSEI",
          label: "Nifty 50",
          last: 24350.5,
          change_1d_pct: 0.85,
          change_1m_pct: 2.1,
          change_1y_pct: 14.2,
          sparkline: [24000, 24150, 24350.5],
          source: "yfinance",
          as_of: new Date().toISOString(),
          freshness: "fresh",
        },
        "^INDIAVIX": {
          symbol: "^INDIAVIX",
          label: "India VIX",
          last: null,
          change_1d_pct: null,
          change_1m_pct: null,
          change_1y_pct: null,
          sparkline: [],
          source: "yfinance",
          as_of: new Date().toISOString(),
          freshness: "error",
          reason: "feed timeout",
        },
      },
    };

    render(<MacroStrip macro={payload} loading={false} error={null} />);
    expect(screen.getByText("Nifty 50")).toBeInTheDocument();
    expect(screen.getByText("+0.85%")).toBeInTheDocument();
    expect(screen.getByText("India VIX")).toBeInTheDocument();
    expect(screen.getByText(/n\/a: feed timeout/i)).toBeInTheDocument();
    expect(screen.getByText("stale")).toBeInTheDocument();
  });
});
