import { describe, expect, it } from "vitest";
import { scoreMorningRegime } from "../lib/analytics/morningBriefRegime";

describe("scoreMorningRegime", () => {
  it("matches Risk-On, Risk-Off, and Neutral/Transition rules identically to Python", () => {
    expect(
      scoreMorningRegime({
        nifty_trend: "above_200dma",
        vix: "falling",
        dxy_us10y: "both_falling",
        brent: "falling",
        inr: "stable",
        fii: "unknown",
        gold_vs_equity: "flat",
      }),
    ).toMatchObject({ tag: "Risk-On", total: 4 });

    expect(
      scoreMorningRegime({
        nifty_trend: "below_200dma",
        vix: "rising",
        dxy_us10y: "both_rising",
        brent: "flat",
        inr: "stable",
        fii: "unknown",
        gold_vs_equity: "flat",
      }),
    ).toMatchObject({ tag: "Risk-Off", total: -3 });

    expect(scoreMorningRegime({})).toMatchObject({ tag: "Neutral/Transition", total: 0 });
  });
});
