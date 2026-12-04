import type { MarketCapBucket } from "./portfolio";

export type FreshnessStatus = "fresh" | "stale" | "error";

export interface DataEnvelope {
  source: string;
  as_of: string | null;
  freshness: FreshnessStatus;
}

export interface DatasetMeta extends DataEnvelope {
  count: number;
  reason?: string | null;
}

export interface MetaPayload extends DataEnvelope {
  datasets: Record<string, DatasetMeta>;
}

export interface DailyClosePoint {
  date: string;
  close: number;
}

export interface PriceItem {
  ticker: string;
  symbol: string;
  name?: string | null;
  sector?: string | null;
  ltp: number | null;
  day_change_pct: number | null;
  high_52w: number | null;
  low_52w: number | null;
  avg_turnover_cr_20d?: number | null;
  market_cap_cr?: number | null;
  market_cap_bucket?: MarketCapBucket;
  history_1y: DailyClosePoint[];
  source: string;
  as_of: string | null;
  freshness: FreshnessStatus;
  reason?: string | null;
}

export interface PricesPayload extends DataEnvelope {
  items: Record<string, PriceItem>;
}

export interface MacroSeriesItem {
  symbol: string;
  label: string;
  last: number | null;
  change_1d_pct: number | null;
  change_1m_pct: number | null;
  change_1y_pct: number | null;
  sparkline: number[];
  sparkline_1y?: number[];
  history_1y?: DailyClosePoint[];
  source: string;
  as_of: string | null;
  freshness: FreshnessStatus;
  reason?: string | null;
}

export interface MacroPayload extends DataEnvelope {
  series: Record<string, MacroSeriesItem>;
}

export type NewsEventType =
  | "results"
  | "guidance"
  | "order_win"
  | "M&A"
  | "regulatory"
  | "USFDA"
  | "management"
  | "rating_change"
  | "other";

export interface NewsArticle {
  id: string;
  title: string;
  url: string;
  published_at: string;
  tickers: string[];
  event_type: NewsEventType;
  sentiment: number | null;
  sentiment_method?: string | null;
  sentiment_signals?: string[];
  source: string;
  as_of: string | null;
  freshness: FreshnessStatus;
}

export interface NewsPayload extends DataEnvelope {
  articles: NewsArticle[];
}

export type ForecastTier = "T1" | "T2" | "T3" | "n/a";

export interface ForecastYearEstimate {
  fiscal_year: string;
  revenue: number | null;
  ebitda: number | null;
  pat: number | null;
  eps: number | null;
  target_price: number | null;
  note?: string | null;
}

export interface TickerForecast {
  ticker: string;
  tier: ForecastTier;
  confidence_label: string;
  implied_upside_pct: number | null;
  estimates: ForecastYearEstimate[];
  source: string;
  as_of: string | null;
  freshness: FreshnessStatus;
  reason?: string | null;
}

export interface ForecastsPayload extends DataEnvelope {
  tickers: Record<string, TickerForecast>;
}

export interface BriefImpactItem {
  ticker: string;
  note: string;
  news_ids: string[];
}

export interface BriefPayload extends DataEnvelope {
  generated_by: string;
  provider: string;
  model: string;
  macro_summary: string;
  holdings_impact: BriefImpactItem[];
  risks: string[];
  watchlist_actions: string[];
}

export interface FactorDescriptor {
  key: string;
  label: string;
  macro_symbol: string | null;
}

export interface FactorMapPayload extends DataEnvelope {
  factors: FactorDescriptor[];
  sector_defaults: Record<string, Record<string, number>>;
  tickers: Record<string, Record<string, number>>;
}
