import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DailyBriefCard } from "../components/DailyBriefCard";
import type { MorningBriefPayload } from "../types/data";

function makeSampleBrief(overrides: Partial<MorningBriefPayload> = {}): MorningBriefPayload {
  return {
    meta: {
      date: "2026-12-04",
      generated_at: new Date().toISOString(),
      data_cutoff: "2026-12-04 08:00 IST",
      version: "2.0.0",
      narrative_status: "available",
      narrative_note: null,
      model: "llama-3.3-70b-versatile",
    },
    regime: {
      tag: "Neutral/Transition",
      total: 1,
      scores: {
        nifty_trend: 1,
        vix: 0,
        dxy_us10y: 0,
        brent: 1,
        inr: 0,
        fii: 0,
        gold_vs_equity: -1,
      },
      prev_tag: "Risk-Off",
      changed: true,
    },
    bottom_line: ["Nifty 50 held 25,708.05 while Brent dropped 3.83% 1D."],
    markets: [
      {
        id: "^NSEI",
        label: "Nifty 50",
        group: "India Equities",
        unit: "%",
        level: 25708.05,
        chg_1d: 0.23,
        chg_1w: 1.1,
        chg_1m: 3.4,
        z_1m: 0.45,
        signal: "up",
        note: null,
        dma_50: 25100,
        dma_200: 24200,
      },
      {
        id: "^TNX",
        label: "US 10Y",
        group: "Rates",
        unit: "bps",
        level: 4.38,
        chg_1d: 5.2,
        chg_1w: 8.0,
        chg_1m: 12.0,
        chg_1d_bps: 5.2,
        chg_1w_bps: 8.0,
        chg_1m_bps: 12.0,
        z_1m: 1.85,
        signal: "up",
        note: null,
      },
    ],
    score_inputs: {
      nifty_trend: "above_200dma",
      vix: "flat",
      dxy_us10y: "mixed",
      brent: "falling",
      inr: "stable",
      fii: "unknown",
      gold_vs_equity: "gold_up_equity_down",
      nifty_50dma: 25100,
      nifty_200dma: 24200,
      advance_decline: 0.61,
      advances: 19,
      declines: 31,
      fii_net_cr: -1096.08,
      dii_net_cr: 18.03,
      fii_as_of: "2026-12-03",
    },
    divergences: [
      {
        title: "Rates Pressure Divergence",
        text: "Nifty rose despite US 10Y moving +5.2 bps.",
        generated_by: "llm",
      },
    ],
    sectors: [
      {
        sector: "Energy",
        driver: "Lower Brent crude",
        impact: "positive",
        implication: "Marketing margins expand.",
        watch: "Invalidated above 95 USD Brent.",
        generated_by: "llm",
      },
    ],
    sentiment: {
      score: 0.35,
      n_headlines: 1,
      by_sector: { it: 0.35, chemicals: null, healthcare: null, energy: null },
      items: [
        {
          id: "h1",
          title: "IT exporters see steady BFSI deal pipeline",
          source: "ET Markets",
          sector: "it",
          url: "https://example.com/it",
          score: 0.35,
          label: "positive",
        },
      ],
    },
    calendar: [{ time: "10:00 IST", event: "RBI Watch", consensus: "6.50%", prior: "6.50%" }],
    risks: [{ risk: "US yield spike", level: "High", action: "Monitor 200DMA", generated_by: "llm" }],
    data_gaps: ["FII/DII net cash flows unavailable"],
    ...overrides,
  };
}

describe("DailyBriefCard", () => {
  it("renders regime badge, bps yield, z-score highlight, AI tags, archive dropdown, and expandable headlines", () => {
    const onSelectDate = vi.fn();
    render(
      <DailyBriefCard
        brief={makeSampleBrief()}
        archiveDates={["2026-12-04", "2026-12-03"]}
        selectedDate="latest"
        onSelectDate={onSelectDate}
        loading={false}
        error={null}
      />,
    );

    expect(screen.getByText(/Neutral\/Transition \(\+1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Shifted from Risk-Off/i)).toBeInTheDocument();
    expect(screen.getByText("+5.2 bps")).toBeInTheDocument();
    expect(screen.getByText("+1.85σ")).toBeInTheDocument();
    expect(screen.getByText("19A / 31D (0.61x)")).toBeInTheDocument();
    expect(screen.getByText("-₹1,096.08 Cr")).toBeInTheDocument();
    expect(screen.getByText("+₹18.03 Cr")).toBeInTheDocument();
    expect(screen.getAllByText(/AI-drafted, verify before use/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/FII\/DII net cash flows unavailable/i)).toBeInTheDocument();

    // Headlines are collapsed initially and expand on click
    expect(screen.queryByText(/IT exporters see steady BFSI/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Show Underlying Headlines/i }));
    expect(screen.getByText(/IT exporters see steady BFSI/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Select brief date"), { target: { value: "2026-12-03" } });
    expect(onSelectDate).toHaveBeenCalledWith("2026-12-03");
  });

  it("renders quantitative brief cleanly when narrative is unavailable", () => {
    render(
      <DailyBriefCard
        brief={makeSampleBrief({
          meta: {
            date: "2026-12-04",
            generated_at: new Date().toISOString(),
            data_cutoff: "2026-12-04 08:00 IST",
            version: "2.0.0",
            narrative_status: "unavailable",
            narrative_note: "GROQ_API_KEY missing",
          },
          divergences: [],
          sectors: [],
          risks: [],
        })}
        loading={false}
        error={null}
      />,
    );

    expect(screen.getByText(/GROQ_API_KEY missing/i)).toBeInTheDocument();
    expect(screen.getByText("Nifty 50")).toBeInTheDocument();
  });
});
