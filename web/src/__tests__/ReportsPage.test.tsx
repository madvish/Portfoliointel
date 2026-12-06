import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportsPage } from "../pages/ReportsPage";

describe("ReportsPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders macro and stock reports, TP upside vs LTP, setup banner, and filters", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("reports.json")) {
        return new Response(
          JSON.stringify({
            source: "telegram:@EquityResearchReportsbyMWIZ",
            as_of: new Date().toISOString(),
            freshness: "stale",
            reason: "Telegram secrets missing (TELEGRAM_API_ID/HASH/SESSION)",
            channel: "EquityResearchReportsbyMWIZ",
            last_message_id: 901,
            stats: {
              scanned: 50,
              matched_stock: 2,
              matched_macro_sector: 1,
              discarded: 47,
            },
            stock_reports: [
              {
                id: "901",
                message_id: 901,
                filename: "BEL_MotilalOswal_Buy_TP500.pdf",
                tickers: ["BEL"],
                broker: "Motilal Oswal",
                report_date: "2026-12-06",
                published_at: new Date().toISOString(),
                title: "BEL Q2 Defence Orderbook Acceleration",
                rating: "BUY",
                target_price: 500,
                cmp_in_report: 400,
                valuation_basis: "28x FY28E EPS",
                summary: "Strong defence electronics order inflow supports margin expansion.",
                detailed_summary: "Q2FY27 defence revenue rose 22% YoY with EBITDA margin expanding 140bps.\nManagement reiterated 15-17% revenue guidance.",
                financial_highlights: ["Q2FY27 Revenue +22% YoY", "EBITDA margin 25.1%"],
                key_points: ["Orderbook visibility > 3 years"],
                catalysts: ["QRSAM award"],
                risks: ["Execution delay"],
                ai_synthesized: true,
              },
              {
                id: "900",
                message_id: 900,
                filename: "SBIN_ICICI_Hold.pdf",
                tickers: ["SBIN"],
                broker: "ICICI Securities",
                report_date: "2026-12-06",
                published_at: new Date().toISOString(),
                title: "SBIN Steady Credit Growth",
                rating: "HOLD",
                target_price: null,
                cmp_in_report: null,
                summary: "Asset quality remains stable with modest NIM moderation.",
                key_points: ["Credit cost below 50bps"],
                catalysts: [],
                risks: [],
                ai_synthesized: true,
              },
            ],
            macro_reports: [
              {
                id: "899",
                message_id: 899,
                filename: "RBI_MPC_Strategy_Kotak.pdf",
                broker: "Kotak Institutional Equities",
                report_date: "2026-12-06",
                published_at: new Date().toISOString(),
                title: "RBI Policy Hold and Liquidity Outlook",
                scope: "Macro",
                sectors: ["Banking"],
                summary: "MPC keeps repo rate unchanged while easing CRR liquidity.",
                key_takeaways: ["Benign core inflation trajectory"],
                market_implication: "Constructive for private banks and NBFCs.",
                ai_synthesized: true,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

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
                day_change_pct: 1.2,
                high_52w: 430,
                low_52w: 280,
                avg_turnover_cr_20d: 400,
                history_1y: [],
                source: "yfinance",
                as_of: new Date().toISOString(),
                freshness: "fresh",
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response("{}", { status: 404 });
    });

    render(
      <MemoryRouter>
        <ReportsPage
          holdings={[
            {
              ticker: "BEL",
              quantity: 10,
              avgCost: 300,
              buyDate: "2025-01-10",
            },
          ]}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/BEL Q2 Defence Orderbook Acceleration/i)).toBeTruthy();
    });

    expect(screen.getByText(/Telegram PDF Scanner Notice:/i)).toBeTruthy();
    expect(screen.getByText(/RBI Policy Hold and Liquidity Outlook/i)).toBeTruthy();
    expect(screen.getByText(/TP ₹500/i)).toBeTruthy();
    expect(screen.getByText(/\(\+25\.00%\)/i)).toBeTruthy();
    expect(screen.getByText(/SBIN Steady Credit Growth/i)).toBeTruthy();

    // Expand detailed summary and verify bulleted action pointers (no paragraph wall)
    expect(screen.queryByText(/Management reiterated 15-17% revenue guidance/i)).toBeNull();
    const detailButtons = screen.getAllByRole("button", { name: /View Detailed Summary/i });
    const belDetailBtn = detailButtons[1];
    expect(belDetailBtn).toBeDefined();
    if (belDetailBtn) fireEvent.click(belDetailBtn);
    expect(screen.getByText(/Key Pointers & Action Points/i)).toBeTruthy();
    const guidanceItem = screen.getByText(/Management reiterated 15-17% revenue guidance/i);
    expect(guidanceItem.closest("li")).toBeTruthy();
    expect(screen.getByText(/Q2FY27 Revenue \+22% YoY/i)).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/My Holdings Only/i));
    expect(screen.getByText(/BEL Q2 Defence Orderbook Acceleration/i)).toBeTruthy();
    expect(screen.queryByText(/SBIN Steady Credit Growth/i)).toBeNull();

    fireEvent.click(screen.getByLabelText(/My Holdings Only/i));
    fireEvent.change(screen.getByLabelText(/Filter stock ticker/i), {
      target: { value: "SBIN" },
    });
    expect(screen.queryByText(/BEL Q2 Defence Orderbook Acceleration/i)).toBeNull();
    expect(screen.getByText(/SBIN Steady Credit Growth/i)).toBeTruthy();
  });
});
