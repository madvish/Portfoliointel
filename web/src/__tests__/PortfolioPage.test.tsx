import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortfolioPage } from "../pages/PortfolioPage";
import type { Holding } from "../types/portfolio";

describe("PortfolioPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("previews allocation CSV and imports holdings via callback", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          source: "yfinance",
          as_of: new Date().toISOString(),
          freshness: "fresh",
          items: {
            TCS: {
              ticker: "TCS",
              symbol: "TCS.NS",
              ltp: 4000,
              day_change_pct: 1.5,
              high_52w: 4400,
              low_52w: 3300,
              history_1y: [],
              source: "yfinance",
              as_of: new Date().toISOString(),
              freshness: "fresh",
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const onChange = vi.fn<(next: Holding[]) => void>();
    render(
      <MemoryRouter>
        <PortfolioPage holdings={[]} onChangeHoldings={onChange} numberScale="crore" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());

    const textarea = screen.getByPlaceholderText(/Name,Avg\. Price/i);
    fireEvent.change(textarea, {
      target: { value: "Name,Avg. Price,\nTCS ,3500.00,50.00%" },
    });

    expect(screen.getByText("allocation")).toBeInTheDocument();
    const importBtn = screen.getByRole("button", { name: /Replace Portfolio \(1\)/i });
    fireEvent.click(importBtn);

    expect(onChange).toHaveBeenCalledTimes(1);
    const imported = onChange.mock.calls[0]?.[0];
    expect(imported?.[0]?.ticker).toBe("TCS");
    // 50% of default 1,000,000 at LTP 4000 = 125 shares
    expect(imported?.[0]?.quantity).toBeCloseTo(125, 2);
  });
});
