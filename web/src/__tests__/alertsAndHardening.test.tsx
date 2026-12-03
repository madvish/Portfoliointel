import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AlertsPanel } from "../components/AlertsPanel";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { buildAlerts } from "../lib/analytics/alerts";
import { analyzePortfolio } from "../lib/analytics/portfolio";
import type { MetaPayload, NewsArticle } from "../types/data";
import type { Holding } from "../types/portfolio";

function ThrowingWidget({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Simulated chart crash");
  }
  return <div>Recovered content</div>;
}

describe("buildAlerts and AlertsPanel", () => {
  it("flags >24h stale datasets, missing prices, >20 holdings, and USFDA/negative news", () => {
    const now = Date.parse("2026-12-03T17:00:00+05:30");
    const meta: MetaPayload = {
      source: "pipeline",
      as_of: "2026-12-03T17:00:00+05:30",
      freshness: "fresh",
      datasets: {
        prices: {
          source: "yfinance",
          as_of: "2026-12-01T10:00:00+05:30", // > 24h old
          freshness: "fresh",
          count: 1,
        },
      },
    };

    const holdings: Holding[] = Array.from({ length: 21 }, (_, idx) => ({
      ticker: idx === 0 ? "LUPIN" : `STK${idx}`,
      quantity: 10,
      avgCost: 100,
    }));

    const { summary } = analyzePortfolio(holdings, {}, null, now);
    const articles: NewsArticle[] = [
      {
        id: "usfda1",
        title: "Lupin gets USFDA Form 483 observations",
        url: "https://example.com/lupin",
        published_at: "2026-12-03T12:00:00+05:30",
        tickers: ["LUPIN"],
        event_type: "USFDA",
        sentiment: -0.5,
        source: "ET",
        as_of: "2026-12-03T12:00:00+05:30",
        freshness: "fresh",
      },
    ];

    const alerts = buildAlerts({
      meta,
      metaError: null,
      holdings,
      summary,
      prices: {},
      articles,
      nowMs: now,
    });

    expect(alerts.some((a) => a.id === "stale-prices")).toBe(true);
    expect(alerts.some((a) => a.id === "unpriced-holdings")).toBe(true);
    expect(alerts.some((a) => a.id === "consolidation-target")).toBe(true);
    expect(alerts.some((a) => a.id === "news-usfda1")).toBe(true);

    render(
      <MemoryRouter>
        <AlertsPanel alerts={alerts} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Dataset "prices" is stale/i)).toBeInTheDocument();
    expect(screen.getByText(/LUPIN · USFDA alert/i)).toBeInTheDocument();
  });
});

describe("ErrorBoundary", () => {
  it("catches render errors and displays recovery UI", () => {
    const { rerender } = render(
      <ErrorBoundary>
        <ThrowingWidget shouldThrow />
      </ErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(/Simulated chart crash/i)).toBeInTheDocument();

    rerender(
      <ErrorBoundary>
        <ThrowingWidget shouldThrow={false} />
      </ErrorBoundary>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Retry View/i }));
    expect(screen.getByText("Recovered content")).toBeInTheDocument();
  });
});
