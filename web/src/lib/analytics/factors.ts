import type { FactorMapPayload, MacroPayload } from "../../types/data";
import type { EnrichedHolding } from "./portfolio";

export interface PortfolioFactorExposureRow {
  key: string;
  label: string;
  netExposure: number;
  macroSymbol: string | null;
  macroMove1dPct: number | null;
  estimatedPortfolioImpactPct: number | null;
}

export function resolveTickerFactors(
  ticker: string,
  sector: string,
  factorMap: FactorMapPayload | null,
  overrides: Record<string, Record<string, number>> = {},
): Record<string, number> {
  const upper = ticker.trim().toUpperCase();
  const baseSector = factorMap?.sector_defaults?.[sector] ?? {};
  const baseTicker = factorMap?.tickers?.[upper] ?? {};
  const userTicker = overrides[upper] ?? {};

  return {
    ...baseSector,
    ...baseTicker,
    ...userTicker,
  };
}

export function computePortfolioFactorExposure(
  rows: EnrichedHolding[],
  factorMap: FactorMapPayload | null,
  macro: MacroPayload | null,
  overrides: Record<string, Record<string, number>> = {},
): PortfolioFactorExposureRow[] {
  const factors = factorMap?.factors ?? [];
  if (factors.length === 0) return [];

  const totalWeight = rows.reduce((acc, r) => acc + (r.weightPct ?? 0), 0);

  return factors.map((f) => {
    let weightedSum = 0;
    for (const row of rows) {
      const w = (row.weightPct ?? 0) / (totalWeight > 0 ? totalWeight : 100);
      const map = resolveTickerFactors(row.ticker, row.sector, factorMap, overrides);
      weightedSum += w * (map[f.key] ?? 0);
    }

    const netExposure = Number(weightedSum.toFixed(2));
    const macroMove1dPct = f.macro_symbol
      ? macro?.series?.[f.macro_symbol]?.change_1d_pct ?? null
      : null;
    const estimatedPortfolioImpactPct =
      macroMove1dPct !== null
        ? Number((netExposure * macroMove1dPct).toFixed(2))
        : null;

    return {
      key: f.key,
      label: f.label,
      netExposure,
      macroSymbol: f.macro_symbol,
      macroMove1dPct,
      estimatedPortfolioImpactPct,
    };
  });
}
