export type NumberScale = "exact" | "lakh" | "crore";
export type ThemeMode = "dark" | "light";
export type MarketCapBucket = "Large" | "Mid" | "Small" | "Micro" | "Unknown";
export type ConsolidationAction = "keep" | "trim" | "exit";

export interface Holding {
  ticker: string;
  name?: string;
  sector?: string;
  marketCapBucket?: MarketCapBucket;
  quantity: number;
  avgCost: number;
  buyDate?: string;
}

export interface ConvictionWeights {
  upsideToTarget: number;
  forecastGrowth: number;
  valuationVsHistory: number;
  newsSentimentTrend: number;
  momentum6m: number;
  liquidity: number;
}

export interface UserSettings {
  theme: ThemeMode;
  numberScale: NumberScale;
  convictionWeights: ConvictionWeights;
  targetHoldingsCount: number;
}
