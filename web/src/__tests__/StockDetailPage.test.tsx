import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONVICTION_WEIGHTS } from "../lib/storage/research";
import { StockDetailPage } from "../pages/StockDetailPage";

describe("StockDetailPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("renders conviction score breakdown, factor map, and saves GAMMA PI note", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("prices.json")) {
        return new Response(
          JSON.stringify({
            source: "yfinance",
            as_of: new Date().toISOString(),
            freshness: "fresh",
            items: {
              BEL: {
                ticker: "BEL",
                symbol: "BEL.NS",
                ltp: 420,
                day_change_pct: 1.5,
                high_52w: 450,
                low_52w: 280,
                avg_turnover_cr_20d: 450,
                history_1y: [
                  { date: "2026-12-01", close: 410 },
                  { date: "2026-12-02", close: 414 },
                  { date: "2026-12-03", close: 420 },
                ],
                source: "yfinance",
                as_of: new Date().toISOString(),
                freshness: "fresh",
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("factor_map.json")) {
        return new Response(
          JSON.stringify({
            source: "manual-factor-map",
            as_of: new Date().toISOString(),
            freshness: "fresh",
            factors: [{ key: "nifty", label: "Nifty 50 Beta", macro_symbol: "^NSEI" }],
            sector_defaults: {},
            tickers: { BEL: { nifty: 1.0 } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          source: "test",
          as_of: new Date().toISOString(),
          freshness: "fresh",
          series: {},
          tickers: {},
          articles: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    render(
      <MemoryRouter initialEntries={["/stock/BEL"]}>
        <Routes>
          <Route
            path="/stock/:ticker"
            element={
              <StockDetailPage
                holdings={[]}
                convictionWeights={DEFAULT_CONVICTION_WEIGHTS}
                factorOverrides={{}}
                theme="dark"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Conviction Score Breakdown/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Nifty 50 Beta/i)).toBeInTheDocument();

    const variantInput = screen.getByPlaceholderText(/Where is consensus wrong/i);
    fireEvent.change(variantInput, { target: { value: "Order book margin mix higher by 120bps" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Note/i }));

    expect(screen.getByText(/Saved/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("portfoliointel.stockNotes.v1")).toContain(
      "Order book margin mix",
    );
  });
});
