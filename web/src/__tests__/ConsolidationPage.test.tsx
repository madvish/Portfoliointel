import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONVICTION_WEIGHTS } from "../lib/storage/research";
import { ConsolidationPage } from "../pages/ConsolidationPage";
import type { Holding } from "../types/portfolio";

describe("ConsolidationPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("renders ranked holdings, updates Keep/Trim/Exit decisions, and toggles Blind Test", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          source: "test",
          as_of: new Date().toISOString(),
          freshness: "fresh",
          items: {
            BEL: {
              ticker: "BEL",
              symbol: "BEL.NS",
              ltp: 400,
              day_change_pct: 1.0,
              high_52w: 450,
              low_52w: 300,
              avg_turnover_cr_20d: 300,
              history_1y: [],
              source: "yfinance",
              as_of: new Date().toISOString(),
              freshness: "fresh",
            },
            LUPIN: {
              ticker: "LUPIN",
              symbol: "LUPIN.NS",
              ltp: 2000,
              day_change_pct: -0.5,
              high_52w: 2200,
              low_52w: 1500,
              avg_turnover_cr_20d: 120,
              history_1y: [],
              source: "yfinance",
              as_of: new Date().toISOString(),
              freshness: "fresh",
            },
          },
          tickers: {},
          articles: [],
          series: {},
          factors: [],
          sector_defaults: {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const holdings: Holding[] = [
      { ticker: "BEL", sector: "Industrials", quantity: 10, avgCost: 300 },
      { ticker: "LUPIN", sector: "Healthcare", quantity: 5, avgCost: 1800 },
    ];

    render(
      <MemoryRouter>
        <ConsolidationPage
          holdings={holdings}
          convictionWeights={DEFAULT_CONVICTION_WEIGHTS}
          factorOverrides={{}}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("BEL")).toBeInTheDocument();
    });

    const lupinGroup = screen.getByRole("group", { name: "Decision for LUPIN" });
    const exitBtn = lupinGroup.querySelectorAll("button")[2]!;
    fireEvent.click(exitBtn);

    expect(screen.getByText("0.00%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Blind Test/i }));
    expect(screen.getByText("HOLDING-01")).toBeInTheDocument();
  });
});
