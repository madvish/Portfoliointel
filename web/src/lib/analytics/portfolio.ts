import type { PriceItem } from "../../types/data";
import type { Holding, MarketCapBucket } from "../../types/portfolio";
import { resolveMarketCapBucket, resolveSector } from "../format";
import { computeXirr, type Cashflow } from "./xirr";

export interface EnrichedHolding {
  holding: Holding;
  ticker: string;
  name: string;
  sector: string;
  marketCapBucket: MarketCapBucket;
  ltp: number | null;
  dayChangePct: number | null;
  investedValue: number;
  currentValue: number | null;
  pnl: number | null;
  pnlPct: number | null;
  dayChangeValue: number | null;
  weightPct: number | null;
  xirrPct: number | null;
  xirrReason: string | null;
  priceReason: string | null;
}

export interface ExposureBucket {
  label: string;
  value: number;
  invested: number;
  liveValue: number | null;
  pnl: number | null;
  pnlPct: number | null;
  dayChangeValue: number | null;
  dayChangePct: number | null;
  weightPct: number;
  count: number;
}

export interface PortfolioSummary {
  holdingsCount: number;
  pricedCount: number;
  unpricedTickers: string[];
  totalInvested: number;
  totalValue: number | null;
  totalPnl: number | null;
  totalPnlPct: number | null;
  dayChangeValue: number | null;
  dayChangePct: number | null;
  portfolioXirrPct: number | null;
  portfolioXirrReason: string | null;
  top5ConcentrationPct: number | null;
  hhi: number | null;
  sectorExposure: ExposureBucket[];
  marketCapExposure: ExposureBucket[];
  topGainers: EnrichedHolding[];
  topLosers: EnrichedHolding[];
}

function buildValuationDate(asOf: string | null | undefined, nowMs: number): Date {
  if (asOf) {
    const parsed = Date.parse(asOf);
    if (!Number.isNaN(parsed)) return new Date(parsed);
  }
  return new Date(nowMs);
}

function parseBuyDate(buyDate: string | undefined): Date | null {
  if (!buyDate) return null;
  const trimmed = buyDate.trim();
  if (!trimmed) return null;
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : new Date(parsed);
}

function aggregateExposure(
  rows: EnrichedHolding[],
  keyFn: (row: EnrichedHolding) => string,
  totalBase: number,
): ExposureBucket[] {
  if (totalBase <= 0) return [];
  const map = new Map<
    string,
    {
      value: number;
      invested: number;
      liveSum: number;
      daySum: number;
      hasUnpriced: boolean;
      hasMissingDay: boolean;
      count: number;
    }
  >();

  for (const row of rows) {
    const val = row.currentValue ?? row.investedValue;
    const key = keyFn(row);
    const prev = map.get(key) ?? {
      value: 0,
      invested: 0,
      liveSum: 0,
      daySum: 0,
      hasUnpriced: false,
      hasMissingDay: false,
      count: 0,
    };
    prev.value += val;
    prev.invested += row.investedValue;
    if (row.currentValue === null) {
      prev.hasUnpriced = true;
    } else {
      prev.liveSum += row.currentValue;
    }
    if (row.dayChangeValue === null) {
      prev.hasMissingDay = true;
    } else {
      prev.daySum += row.dayChangeValue;
    }
    prev.count += 1;
    map.set(key, prev);
  }

  return Array.from(map.entries())
    .map(([label, agg]) => {
      const liveValue = agg.hasUnpriced ? null : agg.liveSum;
      const pnl = liveValue !== null ? liveValue - agg.invested : null;
      const pnlPct = pnl !== null && agg.invested > 0 ? (pnl / agg.invested) * 100 : null;
      const dayChangeValue = agg.hasUnpriced || agg.hasMissingDay ? null : agg.daySum;
      const dayChangePct =
        dayChangeValue !== null && liveValue !== null && liveValue - dayChangeValue > 0
          ? (dayChangeValue / (liveValue - dayChangeValue)) * 100
          : null;

      return {
        label,
        value: agg.value,
        invested: agg.invested,
        liveValue,
        pnl,
        pnlPct,
        dayChangeValue,
        dayChangePct,
        weightPct: (agg.value / totalBase) * 100,
        count: agg.count,
      };
    })
    .sort((a, b) => b.value - a.value);
}

export function analyzePortfolio(
  holdings: Holding[],
  prices: Record<string, PriceItem>,
  asOf?: string | null,
  nowMs: number = Date.now(),
): { rows: EnrichedHolding[]; summary: PortfolioSummary } {
  const valuationDate = buildValuationDate(asOf, nowMs);

  const prelim: EnrichedHolding[] = holdings.map((holding) => {
    const ticker = holding.ticker.trim().toUpperCase();
    const priceItem = prices[ticker];
    const ltp = priceItem?.ltp ?? null;
    const dayChangePct = priceItem?.day_change_pct ?? null;
    const investedValue = holding.quantity * holding.avgCost;
    const currentValue = ltp !== null ? holding.quantity * ltp : null;
    const pnl = currentValue !== null ? currentValue - investedValue : null;
    const pnlPct = pnl !== null && investedValue > 0 ? (pnl / investedValue) * 100 : null;

    let dayChangeValue: number | null = null;
    if (currentValue !== null && dayChangePct !== null && dayChangePct !== -100) {
      const prevValue = currentValue / (1 + dayChangePct / 100);
      dayChangeValue = currentValue - prevValue;
    }

    const buyDate = parseBuyDate(holding.buyDate);
    let xirrPct: number | null = null;
    let xirrReason: string | null = null;

    if (!buyDate) {
      xirrReason = "Buy date missing";
    } else if (currentValue === null) {
      xirrReason = "Live price missing";
    } else if (buyDate.getTime() >= valuationDate.getTime()) {
      xirrReason = "Buy date is not before valuation date";
    } else {
      const irr = computeXirr([
        { date: buyDate, amount: -investedValue },
        { date: valuationDate, amount: currentValue },
      ]);
      if (irr === null) {
        xirrReason = "XIRR did not converge";
      } else {
        xirrPct = irr * 100;
      }
    }

    const priceReason =
      ltp === null
        ? priceItem?.reason ?? `${ticker} not in prices.json`
        : null;

    return {
      holding,
      ticker,
      name: holding.name?.trim() || priceItem?.name?.trim() || ticker,
      sector: resolveSector(priceItem, holding.sector),
      marketCapBucket: resolveMarketCapBucket(priceItem, holding.marketCapBucket),
      ltp,
      dayChangePct,
      investedValue,
      currentValue,
      pnl,
      pnlPct,
      dayChangeValue,
      weightPct: null,
      xirrPct,
      xirrReason,
      priceReason,
    };
  });

  const totalInvested = prelim.reduce((acc, r) => acc + r.investedValue, 0);
  const pricedRows = prelim.filter((r) => r.currentValue !== null);
  const unpricedTickers = prelim.filter((r) => r.currentValue === null).map((r) => r.ticker);

  // Use live market value when every holding is priced; fallback to mixed/invested base for weight display
  const totalLiveValue =
    prelim.length > 0 && unpricedTickers.length === 0
      ? pricedRows.reduce((acc, r) => acc + (r.currentValue ?? 0), 0)
      : null;

  const weightDenominator = prelim.reduce(
    (acc, r) => acc + (r.currentValue ?? r.investedValue),
    0,
  );

  const rows = prelim.map((row) => {
    const rowBase = row.currentValue ?? row.investedValue;
    const weightPct = weightDenominator > 0 ? (rowBase / weightDenominator) * 100 : null;
    return { ...row, weightPct };
  });

  const weightsDesc = rows
    .map((r) => r.weightPct ?? 0)
    .filter((w) => w > 0)
    .sort((a, b) => b - a);

  const top5ConcentrationPct =
    weightsDesc.length > 0
      ? weightsDesc.slice(0, 5).reduce((acc, w) => acc + w, 0)
      : null;

  const hhi =
    weightsDesc.length > 0
      ? weightsDesc.reduce((acc, w) => acc + w * w, 0)
      : null;

  const totalPnl = totalLiveValue !== null ? totalLiveValue - totalInvested : null;
  const totalPnlPct =
    totalPnl !== null && totalInvested > 0 ? (totalPnl / totalInvested) * 100 : null;

  const dayRows = rows.filter((r) => r.dayChangeValue !== null);
  const dayChangeValue =
    dayRows.length > 0 && unpricedTickers.length === 0
      ? dayRows.reduce((acc, r) => acc + (r.dayChangeValue ?? 0), 0)
      : null;
  const dayChangePct =
    dayChangeValue !== null && totalLiveValue !== null && totalLiveValue - dayChangeValue > 0
      ? (dayChangeValue / (totalLiveValue - dayChangeValue)) * 100
      : null;

  // Portfolio-level XIRR when all holdings have buy dates and live prices
  let portfolioXirrPct: number | null = null;
  let portfolioXirrReason: string | null = null;

  if (rows.length === 0) {
    portfolioXirrReason = "No holdings";
  } else if (unpricedTickers.length > 0) {
    portfolioXirrReason = `Missing prices for ${unpricedTickers.slice(0, 3).join(", ")}`;
  } else {
    const missingDates = rows.filter((r) => !parseBuyDate(r.holding.buyDate));
    if (missingDates.length > 0) {
      portfolioXirrReason = "Buy dates missing on one or more holdings";
    } else if (totalLiveValue !== null) {
      const cashflows: Cashflow[] = rows.map((r) => ({
        date: parseBuyDate(r.holding.buyDate)!,
        amount: -r.investedValue,
      }));
      cashflows.push({ date: valuationDate, amount: totalLiveValue });
      const irr = computeXirr(cashflows);
      if (irr === null) {
        portfolioXirrReason = "Portfolio XIRR did not converge";
      } else {
        portfolioXirrPct = irr * 100;
      }
    }
  }

  const withDayMove = rows
    .filter((r) => r.dayChangePct !== null)
    .sort((a, b) => (b.dayChangePct ?? 0) - (a.dayChangePct ?? 0));

  const topGainers = withDayMove.filter((r) => (r.dayChangePct ?? 0) >= 0).slice(0, 5);
  const topLosers = [...withDayMove]
    .reverse()
    .filter((r) => (r.dayChangePct ?? 0) < 0)
    .slice(0, 5);

  return {
    rows,
    summary: {
      holdingsCount: rows.length,
      pricedCount: pricedRows.length,
      unpricedTickers,
      totalInvested,
      totalValue: totalLiveValue,
      totalPnl,
      totalPnlPct,
      dayChangeValue,
      dayChangePct,
      portfolioXirrPct,
      portfolioXirrReason,
      top5ConcentrationPct,
      hhi,
      sectorExposure: aggregateExposure(rows, (r) => r.sector, weightDenominator),
      marketCapExposure: aggregateExposure(rows, (r) => r.marketCapBucket, weightDenominator),
      topGainers,
      topLosers,
    },
  };
}
