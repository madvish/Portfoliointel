import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MacroStrip } from "../components/MacroStrip";
import type { MacroPayload } from "../types/data";

describe("MacroStrip", () => {
  it("renders macro items, flags missing values, and styles cards strictly by daily change", () => {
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
        "^GSPC": {
          symbol: "^GSPC",
          label: "S&P 500",
          last: 5900.2,
          change_1d_pct: -0.64,
          change_1m_pct: 1.5,
          change_1y_pct: 18.0,
          // Rising 1Y sparkline must NOT override negative daily performance
          sparkline: [5000, 5400, 5900.2],
          source: "yfinance",
          as_of: new Date().toISOString(),
          freshness: "fresh",
        },
        "^TNX": {
          symbol: "^TNX",
          label: "US 10Y Yield",
          last: 4.2,
          change_1d_pct: 0,
          change_1m_pct: -0.5,
          change_1y_pct: 2.0,
          sparkline: [4.1, 4.15, 4.2],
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

    const niftyCard = screen.getByText("Nifty 50").closest("[data-sentiment]");
    expect(niftyCard).toHaveAttribute("data-sentiment", "positive");
    expect(niftyCard?.className).toContain("dark:bg-[#10251F]");
    expect(niftyCard?.className).toContain("dark:border-[#176B50]");
    expect(screen.getByText("+0.85%").className).toContain("dark:text-[#20C997]");

    const spCard = screen.getByText("S&P 500").closest("[data-sentiment]");
    expect(spCard).toHaveAttribute("data-sentiment", "negative");
    expect(spCard?.className).toContain("dark:bg-[#29151E]");
    expect(spCard?.className).toContain("dark:border-[#713047]");
    expect(screen.getByText("-0.64%").className).toContain("dark:text-[#F06575]");

    const tnxCard = screen.getByText("US 10Y Yield").closest("[data-sentiment]");
    expect(tnxCard).toHaveAttribute("data-sentiment", "neutral");
    expect(tnxCard?.className).toContain("dark:bg-[#131E32]");
    expect(screen.getByText("0.00%").className).toContain("dark:text-[#A0AEC0]");

    const vixCard = screen.getByText("India VIX").closest("[data-sentiment]");
    expect(vixCard).toHaveAttribute("data-sentiment", "neutral");
    expect(screen.getByText(/n\/a: feed timeout/i)).toBeInTheDocument();
    expect(screen.getByText("stale")).toBeInTheDocument();
  });
});
