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

export type MorningBriefRegimeTag = "Risk-On" | "Neutral/Transition" | "Risk-Off";

export interface MorningBriefMarketRow {
  id: string;
  label: string;
  group: string;
  unit: "%" | "bps";
  level: number | null;
  chg_1d: number | null;
  chg_1w: number | null;
  chg_1m: number | null;
  chg_1d_bps?: number | null;
  chg_1w_bps?: number | null;
  chg_1m_bps?: number | null;
  z_1m: number | null;
  signal: "up" | "down" | "flat" | "n/a";
  note: string | null;
  dma_50?: number | null;
  dma_200?: number | null;
}

export interface MorningBriefDivergence {
  title: string;
  text: string;
  generated_by: "llm" | "python";
}

export interface MorningBriefSectorCard {
  sector: string;
  driver: string;
  impact: "positive" | "negative" | "neutral";
  implication: string;
  watch: string;
  generated_by: "llm" | "python";
}

export interface MorningBriefSentimentItem {
  id?: string;
  title: string;
  source: string;
  sector?: string;
  url?: string | null;
  published_at?: string | null;
  score: number | null;
  label: string;
}

export interface MorningBriefSentiment {
  score: number | null;
  n_headlines: number;
  by_sector: {
    it: number | null;
    chemicals: number | null;
    healthcare: number | null;
    energy: number | null;
  };
  items: MorningBriefSentimentItem[];
}

export interface MorningBriefCalendarItem {
  date?: string;
  time: string;
  event: string;
  consensus: string | null;
  prior: string | null;
}

export interface MorningBriefRiskItem {
  risk: string;
  level: string;
  action: string;
  generated_by: "llm" | "python";
}

export interface MorningBriefPayload {
  meta: {
    date: string;
    generated_at: string;
    data_cutoff: string;
    version: string;
    narrative_status: "available" | "stub" | "unavailable";
    narrative_note?: string | null;
    model?: string | null;
  };
  regime: {
    tag: MorningBriefRegimeTag;
    total: number;
    scores: Record<string, -1 | 0 | 1>;
    prev_tag: string | null;
    changed: boolean;
  };
  bottom_line: string[];
  markets: MorningBriefMarketRow[];
  score_inputs: {
    nifty_trend: string;
    vix: string;
    dxy_us10y: string;
    brent: string;
    inr: string;
    fii: string;
    gold_vs_equity: string;
    nifty_50dma?: number | null;
    nifty_200dma?: number | null;
    india_10y?: number | null;
    advance_decline?: number | null;
    advances?: number | null;
    declines?: number | null;
    fii_net_cr?: number | null;
    dii_net_cr?: number | null;
    fii_as_of?: string | null;
  };
  divergences: MorningBriefDivergence[];
  sectors: MorningBriefSectorCard[];
  sentiment: MorningBriefSentiment;
  calendar: MorningBriefCalendarItem[];
  risks: MorningBriefRiskItem[];
  data_gaps: string[];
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

export interface StockResearchReport {
  id: string;
  message_id: number;
  filename: string;
  tickers: string[];
  broker: string;
  report_date: string;
  published_at: string;
  title: string;
  rating: string;
  target_price: number | null;
  cmp_in_report?: number | null;
  valuation_basis?: string;
  summary: string;
  detailed_summary?: string;
  financial_highlights?: string[];
  key_points: string[];
  catalysts: string[];
  risks: string[];
  ai_synthesized: boolean;
  model?: string | null;
}

export interface MacroResearchReport {
  id: string;
  message_id: number;
  filename: string;
  broker: string;
  report_date: string;
  published_at: string;
  title: string;
  scope: string;
  sectors: string[];
  summary: string;
  detailed_summary?: string;
  key_takeaways: string[];
  market_implication: string;
  ai_synthesized: boolean;
  model?: string | null;
}

export interface ReportsPayload extends DataEnvelope {
  channel: string;
  last_message_id: number;
  reason?: string;
  stats: {
    scanned: number;
    matched_stock: number;
    matched_macro_sector: number;
    discarded: number;
    unreadable_pdfs?: number;
    lookback_days?: number;
  };
  stock_reports: StockResearchReport[];
  macro_reports: MacroResearchReport[];
}

export interface VideoIntelItem {
  id: string;
  video_id: string;
  url: string;
  title: string;
  channel: string;
  published_date: string;
  published_at: string;
  duration_sec?: number | null;
  live_status?: string;
  source_type: "channel_live_stream" | "manual_url" | "browser_analyzed";
  tickers: string[];
  sectors: string[];
  transcript?: string;
  transcript_chars?: number;
  transcript_error?: string | null;
  language?: string | null;
  action_points: string[];
  summary_pointers: string[];
  market_implication: string;
  ai_synthesized: boolean;
  model?: string | null;
}

export interface VideosPayload extends DataEnvelope {
  channel: string;
  reason?: string | null;
  videos: VideoIntelItem[];
}
