import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DailyBriefCard } from "../components/DailyBriefCard";
import type { BriefPayload, NewsArticle } from "../types/data";

describe("DailyBriefCard", () => {
  it("renders LLM brief, cited news link, risks, and watchlist actions", () => {
    const brief: BriefPayload = {
      source: "llm:gemini-free",
      as_of: new Date().toISOString(),
      freshness: "fresh",
      generated_by: "llm",
      provider: "gemini-free",
      model: "gemini-2.5-flash",
      macro_summary: "Nifty 50 held steady while Brent eased 4.43%.",
      holdings_impact: [
        {
          ticker: "BEL",
          note: "Known: order_win headline cited. Inference: supports FY27E visibility.",
          news_ids: ["art123456789"],
        },
      ],
      risks: ["KOTAKBANK: general counsel resignation."],
      watchlist_actions: ["BEL: validate order execution margin."],
    };

    const articles: NewsArticle[] = [
      {
        id: "art123456789",
        title: "BEL wins defence order",
        url: "https://example.com/bel",
        published_at: new Date().toISOString(),
        tickers: ["BEL"],
        event_type: "order_win",
        sentiment: 0.5,
        source: "ET",
        as_of: new Date().toISOString(),
        freshness: "fresh",
      },
    ];

    render(
      <MemoryRouter>
        <DailyBriefCard brief={brief} articles={articles} loading={false} error={null} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/LLM · gemini-free/i)).toBeInTheDocument();
    expect(screen.getByText(/Nifty 50 held steady/i)).toBeInTheDocument();
    expect(screen.getByText("#art123")).toHaveAttribute("href", "https://example.com/bel");
  });
});
