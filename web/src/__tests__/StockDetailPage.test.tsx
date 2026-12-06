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

  it("renders separate Sell-Side Broker Target Prices, Research Factors, Source, and detailed summary", async () => {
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
                ltp: 400,
                day_change_pct: 1.0,
                high_52w: 440,
                low_52w: 280,
                avg_turnover_cr_20d: 450,
                history_1y: [
                  { date: "2026-12-01", close: 395 },
                  { date: "2026-12-02", close: 400 },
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
      if (url.endsWith("reports.json")) {
        return new Response(
          JSON.stringify({
            source: "telegram-sellside",
            channel: "EquityResearchReportsbyMWIZ",
            as_of: new Date().toISOString(),
            freshness: "fresh",
            last_message_id: 500,
            stats: { scanned: 20, matched_stock: 1, matched_macro_sector: 0, discarded: 19, lookback_days: 90 },
            stock_reports: [
              {
                id: "tg-500",
                message_id: 500,
                filename: "Motilal_BEL_Q2FY27.pdf",
                tickers: ["BEL"],
                broker: "Motilal Oswal",
                report_date: "2026-11-10",
                published_at: new Date().toISOString(),
                title: "BEL Q2FY27 Result Update",
                rating: "BUY",
                target_price: 520,
                cmp_in_report: 400,
                valuation_basis: "30x FY28E EPS",
                summary: "Strong Q2FY27 execution beats estimates.",
                detailed_summary: "Detailed Q2FY27 note: Defence backlog hit ₹76,000 Cr with steady margin outlook.",
                financial_highlights: ["Q2FY27 PAT +26% YoY"],
                key_points: ["Backlog covers 3.2 years"],
                catalysts: ["AMCA & QRSAM order wins"],
                risks: ["Supply chain delays"],
                ai_synthesized: true,
              },
            ],
            macro_reports: [],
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
      expect(screen.getByText(/Sell-Side Broker Target Prices & Research Factors/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Separate from Yahoo Forecasts/i)).toBeInTheDocument();
    expect(screen.getAllByText(/₹520/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Motilal Oswal/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Q2FY27 PAT \+26% YoY/i)).toBeInTheDocument();
    expect(screen.getByText(/AMCA & QRSAM order wins/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /View Detailed Summary/i }));
    expect(screen.getByText(/Defence backlog hit ₹76,000 Cr/i)).toBeInTheDocument();
  });
});
