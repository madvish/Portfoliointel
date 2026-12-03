import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";

describe("App shell", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders navigation, disclaimer, and freshness status", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("meta.json")) {
        return new Response(
          JSON.stringify({
            source: "phase0-scaffold",
            as_of: "2026-12-03T16:25:00+05:30",
            freshness: "stale",
            datasets: {},
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("macro.json")) {
        return new Response(
          JSON.stringify({
            source: "yfinance",
            as_of: "2026-12-03T16:25:00+05:30",
            freshness: "stale",
            series: {},
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          source: "yfinance",
          as_of: "2026-12-03T16:25:00+05:30",
          freshness: "stale",
          items: {},
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    render(<App />);

    expect(screen.getByText("PORTFOLIOINTEL")).toBeInTheDocument();
    expect(screen.getByText(/Analysis support only/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText("STALE").length).toBeGreaterThan(0);
    });
  });
});
