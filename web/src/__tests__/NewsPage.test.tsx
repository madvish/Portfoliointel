import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewsPage } from "../pages/NewsPage";
import type { Holding } from "../types/portfolio";

describe("NewsPage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("filters articles by ticker, event type, and My Holdings Only", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          source: "rss-aggregator",
          as_of: new Date().toISOString(),
          freshness: "fresh",
          articles: [
            {
              id: "n1",
              title: "BEL bags Rs 1,500 cr defence order",
              url: "https://example.com/1",
              published_at: "2026-12-03T10:00:00+05:30",
              tickers: ["BEL"],
              event_type: "order_win",
              sentiment: 0.5,
              sentiment_method: "rules",
              source: "ET Markets",
              as_of: "2026-12-03T10:05:00+05:30",
              freshness: "fresh",
            },
            {
              id: "n2",
              title: "Sun Pharma gets USFDA Form 483 observations",
              url: "https://example.com/2",
              published_at: "2026-12-03T09:00:00+05:30",
              tickers: ["SUNPHARMA"],
              event_type: "USFDA",
              sentiment: -0.5,
              sentiment_method: "finbert",
              source: "Moneycontrol",
              as_of: "2026-12-03T10:05:00+05:30",
              freshness: "fresh",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const holdings: Holding[] = [{ ticker: "BEL", quantity: 10, avgCost: 200 }];
    render(
      <MemoryRouter>
        <NewsPage holdings={holdings} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("BEL bags Rs 1,500 cr defence order")).toBeInTheDocument();
    });
    expect(screen.getByText("Sun Pharma gets USFDA Form 483 observations")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("My Holdings Only"));
    expect(screen.getByText("BEL bags Rs 1,500 cr defence order")).toBeInTheDocument();
    expect(screen.queryByText("Sun Pharma gets USFDA Form 483 observations")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("My Holdings Only"));
    fireEvent.change(screen.getByLabelText("Filter by event type"), {
      target: { value: "USFDA" },
    });
    expect(screen.queryByText("BEL bags Rs 1,500 cr defence order")).not.toBeInTheDocument();
    expect(screen.getByText("Sun Pharma gets USFDA Form 483 observations")).toBeInTheDocument();
  });
});
