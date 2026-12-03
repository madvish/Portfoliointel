import type {
  FactorMapPayload,
  MacroPayload,
  NewsArticle,
  PriceItem,
  TickerForecast,
} from "../../types/data";
import type { ConsolidationAction, ConvictionWeights } from "../../types/portfolio";
import { scoreStockConviction, type ConvictionResult } from "./conviction";
import { computePortfolioFactorExposure, type PortfolioFactorExposureRow } from "./factors";
import type { EnrichedHolding } from "./portfolio";
import { computeBetaVsNifty, computeCorrelationMatrix, type CorrelatedPair } from "./risk";

export interface ConsolidationRow {
  ticker: string;
  name: string;
  sector: string;
  currentWeightPct: number;
  postWeightPct: number;
  conviction: ConvictionResult;
  impliedUpsidePct: number | null;
  forecastTier: string;
  beta1y: number | null;
  action: ConsolidationAction;
  redundantPeers: Array<{ peer: string; correlation: number }>;
}

export interface SnapshotMetrics {
  holdingsCount: number;
  top5ConcentrationPct: number | null;
  hhi: number | null;
  portfolioBeta: number | null;
  weighted3yImpliedReturnPct: number | null;
  impliedReturnCoveragePct: number;
  sectorWeights: Array<{ sector: string; weightPct: number }>;
  factorExposures: PortfolioFactorExposureRow[];
}

export interface ConsolidationAnalysis {
  rows: ConsolidationRow[];
  before: SnapshotMetrics;
  after: SnapshotMetrics;
  redundantPairs: Array<CorrelatedPair & { bothActive: boolean }>;
}

function actionMultiplier(action: ConsolidationAction): number {
  if (action === "exit") return 0;
  if (action === "trim") return 0.5;
  return 1.0;
}

function computeSnapshotMetrics(
  rows: ConsolidationRow[],
  weightSelector: (r: ConsolidationRow) => number,
  enrichedByTicker: Map<string, EnrichedHolding>,
  factorMap: FactorMapPayload | null,
  macro: MacroPayload | null,
  factorOverrides: Record<string, Record<string, number>>,
): SnapshotMetrics {
  const active = rows
    .map((r) => ({ row: r, w: weightSelector(r) }))
    .filter((x) => x.w > 0);

  if (active.length === 0) {
    return {
      holdingsCount: 0,
      top5ConcentrationPct: null,
      hhi: null,
      portfolioBeta: null,
      weighted3yImpliedReturnPct: null,
      impliedReturnCoveragePct: 0,
      sectorWeights: [],
      factorExposures: [],
    };
  }

  const weightsDesc = active.map((x) => x.w).sort((a, b) => b - a);
  const top5ConcentrationPct = Number(
    weightsDesc.slice(0, 5).reduce((acc, w) => acc + w, 0).toFixed(2),
  );
  const hhi = Number(weightsDesc.reduce((acc, w) => acc + w * w, 0).toFixed(1));

  // Weighted Beta (over positions with valid 1Y beta)
  let betaNum = 0;
  let betaDen = 0;
  for (const { row, w } of active) {
    if (row.beta1y !== null) {
      betaNum += w * row.beta1y;
      betaDen += w;
    }
  }
  const portfolioBeta = betaDen > 0 ? Number((betaNum / betaDen).toFixed(2)) : null;

  // Weighted 3Y Implied Return (over positions with valid target upside)
  let retNum = 0;
  let retDen = 0;
  for (const { row, w } of active) {
    if (row.impliedUpsidePct !== null) {
      retNum += w * row.impliedUpsidePct;
      retDen += w;
    }
  }
  const weighted3yImpliedReturnPct = retDen > 0 ? Number((retNum / retDen).toFixed(2)) : null;

  // Sector weights
  const sectorMap = new Map<string, number>();
  for (const { row, w } of active) {
    sectorMap.set(row.sector, (sectorMap.get(row.sector) ?? 0) + w);
  }
  const sectorWeights = Array.from(sectorMap.entries())
    .map(([sector, weightPct]) => ({ sector, weightPct: Number(weightPct.toFixed(2)) }))
    .sort((a, b) => b.weightPct - a.weightPct);

  // Factor exposures using virtual EnrichedHolding weights
  const weightedHoldings: EnrichedHolding[] = active
    .map(({ row, w }): EnrichedHolding | null => {
      const base = enrichedByTicker.get(row.ticker);
      if (!base) return null;
      return { ...base, weightPct: w };
    })
    .filter((x): x is EnrichedHolding => x !== null);

  const factorExposures = computePortfolioFactorExposure(
    weightedHoldings,
    factorMap,
    macro,
    factorOverrides,
  );

  return {
    holdingsCount: active.length,
    top5ConcentrationPct,
    hhi,
    portfolioBeta,
    weighted3yImpliedReturnPct,
    impliedReturnCoveragePct: Number(retDen.toFixed(1)),
    sectorWeights,
    factorExposures,
  };
}

export function buildConsolidationAnalysis(input: {
  enrichedRows: EnrichedHolding[];
  prices: Record<string, PriceItem>;
  forecasts: Record<string, TickerForecast>;
  articles: NewsArticle[];
  macro: MacroPayload | null;
  factorMap: FactorMapPayload | null;
  factorOverrides: Record<string, Record<string, number>>;
  convictionWeights: ConvictionWeights;
  decisions: Record<string, ConsolidationAction>;
}): ConsolidationAnalysis {
  const {
    enrichedRows,
    prices,
    forecasts,
    articles,
    macro,
    factorMap,
    factorOverrides,
    convictionWeights,
    decisions,
  } = input;

  const niftyHistory = macro?.series?.["^NSEI"]?.history_1y;
  const tickers = enrichedRows.map((r) => r.ticker);
  const corrResult = computeCorrelationMatrix(tickers, prices, 0.8);

  const peerMap = new Map<string, Array<{ peer: string; correlation: number }>>();
  for (const pair of corrResult.highPairs) {
    peerMap.set(pair.a, [...(peerMap.get(pair.a) ?? []), { peer: pair.b, correlation: pair.correlation }]);
    peerMap.set(pair.b, [...(peerMap.get(pair.b) ?? []), { peer: pair.a, correlation: pair.correlation }]);
  }

  const articlesByTicker = new Map<string, NewsArticle[]>();
  for (const art of articles) {
    for (const t of art.tickers) {
      const upper = t.toUpperCase();
      articlesByTicker.set(upper, [...(articlesByTicker.get(upper) ?? []), art]);
    }
  }

  const preliminary = enrichedRows.map((row) => {
    const priceItem = prices[row.ticker] ?? null;
    const forecast = forecasts[row.ticker] ?? null;
    const tickerNews = articlesByTicker.get(row.ticker) ?? [];
    const conviction = scoreStockConviction({
      ticker: row.ticker,
      priceItem,
      forecast,
      articles: tickerNews,
      marketCapBucket: row.marketCapBucket,
      weights: convictionWeights,
    });
    const betaRes = computeBetaVsNifty(priceItem?.history_1y, niftyHistory);
    const action: ConsolidationAction = decisions[row.ticker] ?? "keep";
    const currentWeightPct = row.weightPct ?? 0;

    return {
      ticker: row.ticker,
      name: row.name,
      sector: row.sector,
      currentWeightPct: Number(currentWeightPct.toFixed(2)),
      rawPostWeight: currentWeightPct * actionMultiplier(action),
      conviction,
      impliedUpsidePct: forecast?.implied_upside_pct ?? null,
      forecastTier: forecast?.tier ?? "n/a",
      beta1y: betaRes.beta,
      action,
      redundantPeers: peerMap.get(row.ticker) ?? [],
    };
  });

  // Sort by conviction descending (tie-break by current weight descending)
  preliminary.sort(
    (a, b) =>
      b.conviction.totalScore - a.conviction.totalScore ||
      b.currentWeightPct - a.currentWeightPct,
  );

  const postTotal = preliminary.reduce((acc, r) => acc + r.rawPostWeight, 0);
  const rows: ConsolidationRow[] = preliminary.map((r) => ({
    ticker: r.ticker,
    name: r.name,
    sector: r.sector,
    currentWeightPct: r.currentWeightPct,
    postWeightPct:
      postTotal > 0 && r.rawPostWeight > 0
        ? Number(((r.rawPostWeight / postTotal) * 100).toFixed(2))
        : 0,
    conviction: r.conviction,
    impliedUpsidePct: r.impliedUpsidePct,
    forecastTier: r.forecastTier,
    beta1y: r.beta1y,
    action: r.action,
    redundantPeers: r.redundantPeers,
  }));

  const enrichedByTicker = new Map(enrichedRows.map((r) => [r.ticker, r]));
  const actionMap = new Map(rows.map((r) => [r.ticker, r.action]));

  const before = computeSnapshotMetrics(
    rows,
    (r) => r.currentWeightPct,
    enrichedByTicker,
    factorMap,
    macro,
    factorOverrides,
  );
  const after = computeSnapshotMetrics(
    rows,
    (r) => r.postWeightPct,
    enrichedByTicker,
    factorMap,
    macro,
    factorOverrides,
  );

  const redundantPairs = corrResult.highPairs.map((pair) => ({
    ...pair,
    bothActive:
      (actionMap.get(pair.a) ?? "keep") !== "exit" &&
      (actionMap.get(pair.b) ?? "keep") !== "exit",
  }));

  return { rows, before, after, redundantPairs };
}

export function suggestDecisionsByConviction(
  rows: ConsolidationRow[],
  targetCount: number,
): Record<string, ConsolidationAction> {
  const sorted = [...rows].sort(
    (a, b) =>
      b.conviction.totalScore - a.conviction.totalScore ||
      b.currentWeightPct - a.currentWeightPct,
  );
  const next: Record<string, ConsolidationAction> = {};
  sorted.forEach((row, idx) => {
    next[row.ticker] = idx < targetCount ? "keep" : "exit";
  });
  return next;
}

export function exportConsolidationCsv(rows: ConsolidationRow[]): string {
  const header =
    "ticker,sector,conviction_score,current_weight_pct,action,post_weight_pct,implied_upside_pct,forecast_tier,beta_1y,redundant_peers";
  const body = rows.map((r) =>
    [
      r.ticker,
      r.sector,
      r.conviction.totalScore,
      r.currentWeightPct.toFixed(2),
      r.action,
      r.postWeightPct.toFixed(2),
      r.impliedUpsidePct !== null ? r.impliedUpsidePct.toFixed(2) : "n/a",
      r.forecastTier,
      r.beta1y !== null ? r.beta1y.toFixed(2) : "n/a",
      r.redundantPeers.map((p) => `${p.peer}:${p.correlation.toFixed(2)}`).join(";"),
    ].join(","),
  );
  return [header, ...body].join("\n");
}
