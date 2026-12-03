import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FreshnessBanner } from "../components/FreshnessBanner";
import type { MetaPayload } from "../types/data";

describe("FreshnessBanner", () => {
  it("shows red STALE badge when data is stale or older than 24h", () => {
    const staleMeta: MetaPayload = {
      source: "phase0-scaffold",
      as_of: "2020-01-01T10:00:00+05:30",
      freshness: "stale",
      datasets: {
        prices: {
          source: "phase0-scaffold",
          as_of: "2020-01-01T10:00:00+05:30",
          freshness: "stale",
          count: 0,
        },
      },
    };

    render(<FreshnessBanner meta={staleMeta} loading={false} error={null} />);
    const badge = screen.getByText("STALE");
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("bg-red-600");
  });

  it("shows FRESH badge when timestamp is recent and freshness is fresh", () => {
    const recentIso = new Date().toISOString();
    const freshMeta: MetaPayload = {
      source: "github-actions",
      as_of: recentIso,
      freshness: "fresh",
      datasets: {},
    };

    render(<FreshnessBanner meta={freshMeta} loading={false} error={null} />);
    expect(screen.getByText("FRESH")).toBeInTheDocument();
    expect(screen.queryByText("STALE")).not.toBeInTheDocument();
  });
});
