import type { NewsArticle, PriceItem, TickerForecast } from "../../types/data";
import type { ConvictionWeights, MarketCapBucket } from "../../types/portfolio";
import { DEFAULT_CONVICTION_WEIGHTS } from "../storage/research";
import { computeMomentum6m } from "./risk";

export interface ConvictionComponent {
  key: keyof ConvictionWeights;
  label: string;
  score: number;
  weightPct: number;
  weightedContribution: number;
  rawLabel: string;
  reason: string | null;
}

export interface ConvictionResult {
  ticker: string;
  totalScore: number;
  missingCount: number;
  components: ConvictionComponent[];
  flags: string[];
}

function clamp(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, val));
}

function mapLinear(val: number, inMin: number, inMax: number, outMin = 0, outMax = 100): number {
  if (inMax <= inMin) return (outMin + outMax) / 2;
  const ratio = clamp((val - inMin) / (inMax - inMin), 0, 1);
  return Math.round(outMin + ratio * (outMax - outMin));
}

function computeForecastGrowthPct(forecast: TickerForecast | null): number | null {
  if (!forecast || forecast.estimates.length < 2) return null;
  const first = forecast.estimates[0];
  const last = forecast.estimates[forecast.estimates.length - 1];
  if (!first || !last) return null;
  const years = Math.max(1, forecast.estimates.length - 1);

  if (first.eps !== null && last.eps !== null && first.eps > 0 && last.eps > 0) {
    return Number(((Math.pow(last.eps / first.eps, 1 / years) - 1) * 100).toFixed(2));
  }
  if (first.revenue !== null && last.revenue !== null && first.revenue > 0 && last.revenue > 0) {
    return Number(((Math.pow(last.revenue / first.revenue, 1 / years) - 1) * 100).toFixed(2));
  }
  return null;
}

function computeValuationVsHistoryPct(priceItem: PriceItem | null): number | null {
  if (!priceItem || priceItem.ltp === null || priceItem.history_1y.length < 20) return null;
  const closes = priceItem.history_1y.map((p) => p.close).filter((c) => c > 0);
  if (closes.length === 0) return null;
  const mean1y = closes.reduce((acc, c) => acc + c, 0) / closes.length;
  if (mean1y <= 0) return null;
  // Positive % means trading at a discount below its 1Y average price
  return Number((((mean1y - priceItem.ltp) / mean1y) * 100).toFixed(2));
}

function computeNewsSentimentAvg(articles: NewsArticle[], nowMs: number): { avg: number | null; count: number } {
  const scored = articles.filter((a) => a.sentiment !== null);
  if (scored.length === 0) return { avg: null, count: 0 };

  let weightedSum = 0;
  let totalWeight = 0;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  for (const art of scored) {
    const pubMs = Date.parse(art.published_at);
    const w = !Number.isNaN(pubMs) && nowMs - pubMs <= sevenDaysMs ? 1.5 : 1.0;
    weightedSum += (art.sentiment ?? 0) * w;
    totalWeight += w;
  }

  if (totalWeight <= 0) return { avg: null, count: 0 };
  return { avg: Number((weightedSum / totalWeight).toFixed(3)), count: scored.length };
}

function scoreLiquidity(
  priceItem: PriceItem | null,
  mcap: MarketCapBucket,
): { score: number; rawLabel: string; reason: string | null } {
  const turnover = priceItem?.avg_turnover_cr_20d ?? null;
  if (turnover !== null && turnover > 0) {
    // Log-scale ₹1 Cr (score 20) to ₹500+ Cr (score 100)
    const logVal = Math.log10(Math.max(1, turnover));
    const score = mapLinear(logVal, 0, Math.log10(500), 20, 100);
    return {
      score,
      rawLabel: `₹${turnover.toFixed(1)} Cr/day`,
      reason: null,
    };
  }

  const mcapFallback: Record<MarketCapBucket, number> = {
    Large: 85,
    Mid: 65,
    Small: 45,
    Micro: 25,
    Unknown: 50,
  };
  return {
    score: mcapFallback[mcap],
    rawLabel: `n/a (${mcap} cap fallback)`,
    reason: "20D turnover unavailable",
  };
}

export function scoreStockConviction(input: {
  ticker: string;
  priceItem: PriceItem | null;
  forecast: TickerForecast | null;
  articles: NewsArticle[];
  marketCapBucket?: MarketCapBucket;
  weights?: ConvictionWeights;
  nowMs?: number;
}): ConvictionResult {
  const weights = input.weights ?? DEFAULT_CONVICTION_WEIGHTS;
  const mcap = input.marketCapBucket ?? "Unknown";
  const nowMs = input.nowMs ?? Date.now();

  const rawWeightSum =
    weights.upsideToTarget +
    weights.forecastGrowth +
    weights.valuationVsHistory +
    weights.newsSentimentTrend +
    weights.momentum6m +
    weights.liquidity;
  const denom = rawWeightSum > 0 ? rawWeightSum : 100;

  const upside = input.forecast?.implied_upside_pct ?? null;
  const growth = computeForecastGrowthPct(input.forecast);
  const valDiscount = computeValuationVsHistoryPct(input.priceItem);
  const sentiment = computeNewsSentimentAvg(input.articles, nowMs);
  const mom6m = computeMomentum6m(input.priceItem?.history_1y);
  const liq = scoreLiquidity(input.priceItem, mcap);

  let missingCount = 0;

  const upsideScore = upside !== null ? mapLinear(upside, -20, 40) : 50;
  if (upside === null) missingCount += 1;

  const growthScore = growth !== null ? mapLinear(growth, -10, 30) : 50;
  if (growth === null) missingCount += 1;

  const valScore = valDiscount !== null ? mapLinear(valDiscount, -25, 25) : 50;
  if (valDiscount === null) missingCount += 1;

  const newsScore = sentiment.avg !== null ? mapLinear(sentiment.avg, -0.6, 0.6) : 50;
  if (sentiment.avg === null) missingCount += 1;

  const momScore = mom6m !== null ? mapLinear(mom6m, -30, 50) : 50;
  if (mom6m === null) missingCount += 1;

  if (liq.reason !== null) missingCount += 1;

  const rawComponents: Array<{
    key: keyof ConvictionWeights;
    label: string;
    score: number;
    rawLabel: string;
    reason: string | null;
  }> = [
    {
      key: "upsideToTarget",
      label: "Upside to Target",
      score: upsideScore,
      rawLabel: upside !== null ? `${upside > 0 ? "+" : ""}${upside.toFixed(1)}%` : "n/a",
      reason: upside === null ? "Missing target price or LTP" : null,
    },
    {
      key: "forecastGrowth",
      label: "Forecast Growth (CAGR)",
      score: growthScore,
      rawLabel: growth !== null ? `${growth > 0 ? "+" : ""}${growth.toFixed(1)}%` : "n/a",
      reason: growth === null ? "Missing multi-year forecast" : null,
    },
    {
      key: "valuationVsHistory",
      label: "Valuation vs 1Y History",
      score: valScore,
      rawLabel:
        valDiscount !== null
          ? `${valDiscount >= 0 ? "+" : ""}${valDiscount.toFixed(1)}% vs 1Y avg`
          : "n/a",
      reason: valDiscount === null ? "Insufficient 1Y price history" : null,
    },
    {
      key: "newsSentimentTrend",
      label: "News Sentiment Trend",
      score: newsScore,
      rawLabel:
        sentiment.avg !== null
          ? `${sentiment.avg >= 0 ? "+" : ""}${sentiment.avg.toFixed(2)} (${sentiment.count} news)`
          : "n/a (0 news)",
      reason: sentiment.avg === null ? "No scored articles in 14d" : null,
    },
    {
      key: "momentum6m",
      label: "6M Price Momentum",
      score: momScore,
      rawLabel: mom6m !== null ? `${mom6m >= 0 ? "+" : ""}${mom6m.toFixed(1)}%` : "n/a",
      reason: mom6m === null ? "Insufficient 6M price history" : null,
    },
    {
      key: "liquidity",
      label: "Liquidity (20D Turnover)",
      score: liq.score,
      rawLabel: liq.rawLabel,
      reason: liq.reason,
    },
  ];

  const components: ConvictionComponent[] = rawComponents.map((c) => {
    const wPct = (weights[c.key] / denom) * 100;
    return {
      ...c,
      weightPct: Number(wPct.toFixed(1)),
      weightedContribution: Number(((c.score * wPct) / 100).toFixed(1)),
    };
  });

  const totalScore = Math.round(
    components.reduce((acc, c) => acc + c.weightedContribution, 0),
  );

  const flags: string[] = [];
  if (input.forecast?.tier === "T3") {
    flags.push("Uses T3 model-generated forecast (low confidence)");
  }
  if (sentiment.count === 0) {
    flags.push("No 14d news catalysts detected (neutral sentiment applied)");
  }
  if (upside !== null && upside < 0) {
    flags.push("Trading above target price (negative implied upside)");
  }

  return {
    ticker: input.ticker.toUpperCase(),
    totalScore,
    missingCount,
    components,
    flags,
  };
}
