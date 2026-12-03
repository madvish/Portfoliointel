import type { ConvictionWeights } from "../../types/portfolio";

const WEIGHTS_KEY = "portfoliointel.convictionWeights.v1";
const FACTOR_OVERRIDES_KEY = "portfoliointel.factorOverrides.v1";
const NOTES_KEY = "portfoliointel.stockNotes.v1";

export const DEFAULT_CONVICTION_WEIGHTS: ConvictionWeights = {
  upsideToTarget: 25,
  forecastGrowth: 20,
  valuationVsHistory: 15,
  newsSentimentTrend: 15,
  momentum6m: 15,
  liquidity: 10,
};

export interface StockResearchNote {
  variantView: string;
  materiality: string;
  catalyst: string;
  valuationSanity: string;
  updatedAt: string;
}

export function loadConvictionWeights(): ConvictionWeights {
  try {
    const raw = window.localStorage.getItem(WEIGHTS_KEY);
    if (!raw) return DEFAULT_CONVICTION_WEIGHTS;
    const parsed = JSON.parse(raw) as Partial<ConvictionWeights>;
    return {
      upsideToTarget: Number(parsed.upsideToTarget ?? DEFAULT_CONVICTION_WEIGHTS.upsideToTarget),
      forecastGrowth: Number(parsed.forecastGrowth ?? DEFAULT_CONVICTION_WEIGHTS.forecastGrowth),
      valuationVsHistory: Number(
        parsed.valuationVsHistory ?? DEFAULT_CONVICTION_WEIGHTS.valuationVsHistory,
      ),
      newsSentimentTrend: Number(
        parsed.newsSentimentTrend ?? DEFAULT_CONVICTION_WEIGHTS.newsSentimentTrend,
      ),
      momentum6m: Number(parsed.momentum6m ?? DEFAULT_CONVICTION_WEIGHTS.momentum6m),
      liquidity: Number(parsed.liquidity ?? DEFAULT_CONVICTION_WEIGHTS.liquidity),
    };
  } catch {
    return DEFAULT_CONVICTION_WEIGHTS;
  }
}

export function saveConvictionWeights(weights: ConvictionWeights): void {
  try {
    window.localStorage.setItem(WEIGHTS_KEY, JSON.stringify(weights));
  } catch {
    // Ignore storage errors
  }
}

export function loadFactorOverrides(): Record<string, Record<string, number>> {
  try {
    const raw = window.localStorage.getItem(FACTOR_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, Record<string, number>>)
      : {};
  } catch {
    return {};
  }
}

export function saveFactorOverrides(overrides: Record<string, Record<string, number>>): void {
  try {
    window.localStorage.setItem(FACTOR_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage errors
  }
}

export function loadStockNote(ticker: string): StockResearchNote | null {
  try {
    const raw = window.localStorage.getItem(NOTES_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StockResearchNote>;
    return map[ticker.trim().toUpperCase()] ?? null;
  } catch {
    return null;
  }
}

export function saveStockNote(ticker: string, note: StockResearchNote): void {
  try {
    const raw = window.localStorage.getItem(NOTES_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, StockResearchNote>) : {};
    map[ticker.trim().toUpperCase()] = note;
    window.localStorage.setItem(NOTES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}
