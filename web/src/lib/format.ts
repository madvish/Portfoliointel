import type { FreshnessStatus, MacroSeriesItem, PriceItem } from "../types/data";
import type { MarketCapBucket, NumberScale } from "../types/portfolio";

export const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export function isStale(
  asOf: string | null | undefined,
  freshness?: FreshnessStatus,
  nowMs: number = Date.now(),
): boolean {
  if (freshness && freshness !== "fresh") {
    return true;
  }
  if (!asOf) {
    return true;
  }
  const parsed = Date.parse(asOf);
  if (Number.isNaN(parsed)) {
    return true;
  }
  return nowMs - parsed > STALE_THRESHOLD_MS;
}

export function formatIstTimestamp(asOf: string | null | undefined): string {
  if (!asOf) {
    return "n/a (missing timestamp)";
  }
  const parsed = Date.parse(asOf);
  if (Number.isNaN(parsed)) {
    return "n/a (invalid timestamp)";
  }
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(parsed));
  return `${formatted} IST`;
}

export function formatInr(
  value: number | null | undefined,
  scale: NumberScale = "exact",
  missingReason?: string,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return missingReason ? `n/a (${missingReason})` : "n/a";
  }

  if (scale === "crore") {
    const cr = value / 1e7;
    return `₹${cr.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Cr`;
  }
  if (scale === "lakh") {
    const lakh = value / 1e5;
    return `₹${lakh.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L`;
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatSignedPct(
  value: number | null | undefined,
  missingReason?: string | null,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return missingReason ? `n/a (${missingReason})` : "n/a";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatNumber(
  value: number | null | undefined,
  missingReason?: string | null,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return missingReason ? `n/a (${missingReason})` : "n/a";
  }
  return value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function canRenderCanvas(): boolean {
  if (typeof document === "undefined" || typeof ResizeObserver === "undefined") {
    return false;
  }
  try {
    const probe = document.createElement("canvas");
    return Boolean(probe.getContext && probe.getContext("2d"));
  } catch {
    return false;
  }
}

/** Return full 1Y close series for a macro item, falling back to 30D sparkline if missing. */
export function macroSparklineValues(item: MacroSeriesItem): number[] {
  if (item.sparkline_1y && item.sparkline_1y.length >= 2) {
    return item.sparkline_1y;
  }
  if (item.history_1y && item.history_1y.length >= 2) {
    return item.history_1y.map((p) => p.close);
  }
  return item.sparkline;
}

/** Prefer live AMFI bucket from prices.json when known, else fallback to holding/catalog bucket. */
export function resolveMarketCapBucket(
  priceItem?: PriceItem | null,
  fallbackBucket?: MarketCapBucket,
): MarketCapBucket {
  const live = priceItem?.market_cap_bucket;
  if (live && live !== "Unknown") return live;
  return fallbackBucket ?? "Unknown";
}

function cleanSectorValue(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed || trimmed === "-" || trimmed.toLowerCase() === "n/a" || trimmed.toLowerCase() === "unclassified") {
    return null;
  }
  return trimmed;
}

/** Prefer user/CSV sector when provided, else live sector from prices.json. */
export function resolveSector(
  priceItem?: PriceItem | null,
  preferredSector?: string | null,
): string {
  return (
    cleanSectorValue(preferredSector) ??
    cleanSectorValue(priceItem?.sector) ??
    "Unclassified"
  );
}

export interface HhiDescriptor {
  effectiveStocks: number | null;
  bandLabel: string | null;
  rangesText: string;
}

export const HHI_RANGE_BANDS = [
  { label: "<1k diverse", colorClass: "text-emerald-600 dark:text-[#20C997]" },
  { label: "1k–1.8k balanced", colorClass: "text-amber-600 dark:text-amber-400" },
  { label: ">2.5k concentrated", colorClass: "text-red-600 dark:text-[#F06575]" },
] as const;

export const HHI_RANGES_TEXT = HHI_RANGE_BANDS.map((b) => b.label).join(" · ");

/** Derive effective number of stocks (10,000 / HHI) and institutional concentration band. */
export function describeHhi(hhi: number | null | undefined): HhiDescriptor {
  if (hhi === null || hhi === undefined || !Number.isFinite(hhi) || hhi <= 0) {
    return {
      effectiveStocks: null,
      bandLabel: null,
      rangesText: HHI_RANGES_TEXT,
    };
  }
  const effectiveStocks = Number((10_000 / hhi).toFixed(1));
  let bandLabel = "Concentrated";
  if (hhi < 1000) {
    bandLabel = "Diversified";
  } else if (hhi <= 1800) {
    bandLabel = "Balanced";
  } else if (hhi <= 2500) {
    bandLabel = "Moderate conc.";
  }
  return {
    effectiveStocks,
    bandLabel,
    rangesText: HHI_RANGES_TEXT,
  };
}
