import type { MorningBriefRegimeTag } from "../../types/data";

/**
 * Single source of truth for Morning Analyst Brief regime factor scoring in JS/TS.
 * Mirrors scripts/config.py (FACTOR_SCORE_MAP & REGIME_THRESHOLDS).
 */
export const MORNING_FACTOR_SCORE_MAP: Record<string, Record<string, -1 | 0 | 1>> = {
  nifty_trend: { above_200dma: 1, mixed: 0, below_200dma: -1, unknown: 0 },
  vix: { falling: 1, flat: 0, rising: -1, unknown: 0 },
  dxy_us10y: { both_falling: 1, mixed: 0, both_rising: -1, unknown: 0 },
  brent: { falling: 1, flat: 0, rising: -1, unknown: 0 },
  inr: { appreciating: 1, stable: 0, depreciating: -1, unknown: 0 },
  fii: { net_buyer: 1, mixed: 0, net_seller_3d: -1, unknown: 0 },
  gold_vs_equity: { gold_down_equity_up: 1, flat: 0, gold_up_equity_down: -1, unknown: 0 },
};

export const MORNING_FACTOR_LABELS: Array<{ key: string; label: string; ruleHint: string }> = [
  { key: "nifty_trend", label: "Nifty Trend", ruleHint: "Nifty > 50DMA > 200DMA (+1) / < 200DMA (-1)" },
  { key: "vix", label: "India VIX", ruleHint: "1D falling >2% (+1) / rising >2% (-1)" },
  { key: "dxy_us10y", label: "DXY & US 10Y", ruleHint: "1W both falling (+1) / both rising (-1)" },
  { key: "brent", label: "Brent Crude", ruleHint: "1M falling >5% (+1) / rising >5% (-1)" },
  { key: "inr", label: "USD / INR", ruleHint: "1M INR appreciating >1% (+1) / depreciating (-1)" },
  { key: "fii", label: "FII Flows", ruleHint: "Net buyer (+1) / 3D net seller (-1) / unknown (0)" },
  { key: "gold_vs_equity", label: "Gold vs Equity", ruleHint: "Gold down & Nifty up (+1) / inverse (-1)" },
];

export const MORNING_REGIME_THRESHOLDS = {
  riskOnMin: 4,
  riskOffMax: -3,
} as const;

export function scoreMorningRegime(scoreInputs: Record<string, string | number | null | undefined>): {
  tag: MorningBriefRegimeTag;
  total: number;
  scores: Record<string, -1 | 0 | 1>;
} {
  const scores: Record<string, -1 | 0 | 1> = {};
  let total = 0;

  for (const [factor, mapping] of Object.entries(MORNING_FACTOR_SCORE_MAP)) {
    const raw = scoreInputs[factor];
    const label = typeof raw === "string" && raw ? raw : "unknown";
    const s = mapping[label] ?? 0;
    scores[factor] = s;
    total += s;
  }

  let tag: MorningBriefRegimeTag = "Neutral/Transition";
  if (total >= MORNING_REGIME_THRESHOLDS.riskOnMin) {
    tag = "Risk-On";
  } else if (total <= MORNING_REGIME_THRESHOLDS.riskOffMax) {
    tag = "Risk-Off";
  }

  return { tag, total, scores };
}
