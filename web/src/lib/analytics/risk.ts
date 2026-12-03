import type { DailyClosePoint, PriceItem } from "../../types/data";

export interface BetaResult {
  beta: number | null;
  points: number;
  reason: string | null;
}

export interface CorrelatedPair {
  a: string;
  b: string;
  correlation: number;
}

export interface CorrelationMatrixResult {
  tickers: string[];
  matrix: Record<string, Record<string, number | null>>;
  highPairs: CorrelatedPair[];
}

const MIN_ALIGNED_DAYS = 20;

export function computeDailyReturnMap(history: DailyClosePoint[] | undefined): Map<string, number> {
  const returns = new Map<string, number>();
  if (!history || history.length < 2) return returns;

  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (!prev || !curr || prev.close <= 0) continue;
    returns.set(curr.date, (curr.close - prev.close) / prev.close);
  }
  return returns;
}

function alignedPairs(a: Map<string, number>, b: Map<string, number>): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  for (const [date, va] of a.entries()) {
    const vb = b.get(date);
    if (vb !== undefined) {
      pairs.push([va, vb]);
    }
  }
  return pairs;
}

export function computeBetaVsNifty(
  stockHistory: DailyClosePoint[] | undefined,
  niftyHistory: DailyClosePoint[] | undefined,
): BetaResult {
  const stockRet = computeDailyReturnMap(stockHistory);
  const niftyRet = computeDailyReturnMap(niftyHistory);
  const pairs = alignedPairs(stockRet, niftyRet);

  if (pairs.length < MIN_ALIGNED_DAYS) {
    return {
      beta: null,
      points: pairs.length,
      reason: `Need at least ${MIN_ALIGNED_DAYS} aligned trading days (got ${pairs.length})`,
    };
  }

  let sumX = 0;
  let sumY = 0;
  for (const [y, x] of pairs) {
    sumY += y;
    sumX += x;
  }
  const meanX = sumX / pairs.length;
  const meanY = sumY / pairs.length;

  let cov = 0;
  let varX = 0;
  for (const [y, x] of pairs) {
    const dx = x - meanX;
    cov += dx * (y - meanY);
    varX += dx * dx;
  }

  if (varX <= 1e-12) {
    return { beta: null, points: pairs.length, reason: "Zero benchmark variance" };
  }

  return {
    beta: Number((cov / varX).toFixed(2)),
    points: pairs.length,
    reason: null,
  };
}

export function computePearsonFromReturnMaps(
  a: Map<string, number>,
  b: Map<string, number>,
): number | null {
  const pairs = alignedPairs(a, b);
  if (pairs.length < MIN_ALIGNED_DAYS) return null;

  let sumA = 0;
  let sumB = 0;
  for (const [va, vb] of pairs) {
    sumA += va;
    sumB += vb;
  }
  const meanA = sumA / pairs.length;
  const meanB = sumB / pairs.length;

  let num = 0;
  let denA = 0;
  let denB = 0;
  for (const [va, vb] of pairs) {
    const da = va - meanA;
    const db = vb - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }

  const denom = Math.sqrt(denA * denB);
  if (denom <= 1e-12) return null;
  return Number((num / denom).toFixed(2));
}

export function computeCorrelationMatrix(
  tickers: string[],
  prices: Record<string, PriceItem>,
  threshold = 0.8,
): CorrelationMatrixResult {
  const unique = Array.from(new Set(tickers.map((t) => t.trim().toUpperCase()))).filter(Boolean);
  const returnMaps = new Map<string, Map<string, number>>();
  for (const t of unique) {
    returnMaps.set(t, computeDailyReturnMap(prices[t]?.history_1y));
  }

  const matrix: Record<string, Record<string, number | null>> = {};
  const highPairs: CorrelatedPair[] = [];

  for (let i = 0; i < unique.length; i += 1) {
    const ti = unique[i]!;
    matrix[ti] = {};
    for (let j = 0; j < unique.length; j += 1) {
      const tj = unique[j]!;
      if (i === j) {
        matrix[ti]![tj] = (returnMaps.get(ti)?.size ?? 0) >= MIN_ALIGNED_DAYS ? 1.0 : null;
        continue;
      }
      if (j < i) {
        matrix[ti]![tj] = matrix[tj]?.[ti] ?? null;
        continue;
      }
      const corr = computePearsonFromReturnMaps(returnMaps.get(ti)!, returnMaps.get(tj)!);
      matrix[ti]![tj] = corr;
      if (corr !== null && corr > threshold) {
        highPairs.push({ a: ti, b: tj, correlation: corr });
      }
    }
  }

  highPairs.sort((p1, p2) => p2.correlation - p1.correlation);
  return { tickers: unique, matrix, highPairs };
}

export function computeMomentum6m(history: DailyClosePoint[] | undefined): number | null {
  if (!history || history.length < 60) return null;
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const lookbackIdx = Math.max(0, sorted.length - 127);
  const base = sorted[lookbackIdx];
  if (!latest || !base || base.close <= 0) return null;
  return Number((((latest.close - base.close) / base.close) * 100).toFixed(2));
}
