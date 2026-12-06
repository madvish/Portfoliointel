import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SectorDonut } from "../components/SectorDonut";

describe("SectorDonut", () => {
  it("renders sector pie preview and sector-specific returns table with sorting", () => {
    render(
      <SectorDonut
        numberScale="exact"
        exposure={[
          {
            label: "Financials",
            value: 60_000,
            invested: 50_000,
            liveValue: 60_000,
            pnl: 10_000,
            pnlPct: 20.0,
            dayChangeValue: 594.06,
            dayChangePct: 1.0,
            weightPct: 60.0,
            count: 2,
          },
          {
            label: "IT Services",
            value: 40_000,
            invested: 50_000,
            liveValue: 40_000,
            pnl: -10_000,
            pnlPct: -20.0,
            dayChangeValue: -404.04,
            dayChangePct: -1.0,
            weightPct: 40.0,
            count: 1,
          },
        ]}
      />,
    );

    expect(screen.getByText("Sector Exposure & Returns")).toBeInTheDocument();
    expect(screen.getByText("Financials")).toBeInTheDocument();
    expect(screen.getByText("IT Services")).toBeInTheDocument();
    expect(screen.getByText("+20.00%")).toBeInTheDocument();
    expect(screen.getByText("-20.00%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Return %/i }));
    const rows = screen.getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Financials");
  });
});
