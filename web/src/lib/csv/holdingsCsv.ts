import type { PriceItem } from "../../types/data";
import type { Holding, MarketCapBucket } from "../../types/portfolio";
import { resolveMarketCapBucket, resolveSector } from "../format";
import { lookupNseMeta } from "../metadata/nseCatalog";

export type CsvImportMode = "quantity" | "allocation";

export interface CsvPreviewRow {
  lineNumber: number;
  ticker: string;
  avgCost: number;
  quantity: number | null;
  weightPct: number | null;
  buyDate?: string;
  sector: string;
  marketCapBucket: MarketCapBucket;
  errors: string[];
  warnings: string[];
}

export interface CsvParseResult {
  mode: CsvImportMode;
  rows: CsvPreviewRow[];
  validHoldings: Holding[];
  errorCount: number;
  warningCount: number;
  fileErrors: string[];
}

const VALID_MCAP = new Set<MarketCapBucket>(["Large", "Mid", "Small", "Micro", "Unknown"]);

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function findHeaderIndex(headers: string[], priorityAliases: string[]): number {
  for (const alias of priorityAliases) {
    const idx = headers.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseNumeric(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹,\s%]/g, "").trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function normalizeMcap(raw: string | undefined): MarketCapBucket | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().toLowerCase();
  for (const bucket of VALID_MCAP) {
    if (bucket.toLowerCase() === trimmed || `${bucket.toLowerCase()}cap` === trimmed) {
      return bucket;
    }
  }
  return undefined;
}

function isValidIsoDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const parsed = Date.parse(raw);
  return !Number.isNaN(parsed);
}

export function parseHoldingsCsv(
  csvText: string,
  options: {
    portfolioCapital?: number;
    prices?: Record<string, PriceItem>;
  } = {},
): CsvParseResult {
  const portfolioCapital = options.portfolioCapital ?? 1_000_000;
  const prices = options.prices ?? {};

  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      mode: "quantity",
      rows: [],
      validHoldings: [],
      errorCount: 1,
      warningCount: 0,
      fileErrors: ["CSV must contain a header row and at least one data row."],
    };
  }

  const rawHeaders = splitCsvLine(lines[0] ?? "");
  const headers = rawHeaders.map(normalizeHeader);

  const tickerIdx = headers.findIndex((h) =>
    ["ticker", "symbol", "name", "stock", "tradingsymbol"].includes(h),
  );
  const avgCostIdx = headers.findIndex((h) =>
    ["avgcost", "avgprice", "buyprice", "cost", "averageprice", "price"].includes(h),
  );
  const qtyIdx = headers.findIndex((h) =>
    ["quantity", "qty", "shares", "units"].includes(h),
  );
  let weightIdx = headers.findIndex((h) =>
    ["weight", "weightpct", "allocation", "allocationpct", "pct"].includes(h),
  );
  const buyDateIdx = headers.findIndex((h) =>
    ["buydate", "date", "purchasedate"].includes(h),
  );
  const sectorIdx = findHeaderIndex(headers, [
    "sector",
    "sectorname",
    "sectors",
    "sectorgroup",
    "sectorcategory",
    "sectorindustry",
    "industry",
    "subsector",
    "category",
  ]);
  const mcapIdx = findHeaderIndex(headers, ["marketcap", "mcap", "cap", "marketcapbucket"]);

  // Support broker exports like "Name,Avg. Price," where the 3rd header is blank and values have "%"
  if (qtyIdx === -1 && weightIdx === -1 && rawHeaders.length >= 3) {
    const sampleCols = splitCsvLine(lines[1] ?? "");
    const candidateIdx = headers.findIndex(
      (h, idx) => h === "" && (sampleCols[idx] ?? "").includes("%"),
    );
    if (candidateIdx !== -1) {
      weightIdx = candidateIdx;
    }
  }

  const fileErrors: string[] = [];
  if (tickerIdx === -1) {
    fileErrors.push("Missing ticker/name column (expected e.g. 'ticker' or 'Name').");
  }
  if (avgCostIdx === -1) {
    fileErrors.push("Missing average cost column (expected e.g. 'avg_cost' or 'Avg. Price').");
  }
  if (qtyIdx === -1 && weightIdx === -1) {
    fileErrors.push("Missing either 'quantity'/'qty' or a 'weight'/'%' allocation column.");
  }

  if (fileErrors.length > 0) {
    return {
      mode: "quantity",
      rows: [],
      validHoldings: [],
      errorCount: fileErrors.length,
      warningCount: 0,
      fileErrors,
    };
  }

  const mode: CsvImportMode = qtyIdx !== -1 ? "quantity" : "allocation";
  const rows: CsvPreviewRow[] = [];
  const validHoldings: Holding[] = [];
  const seenTickers = new Set<string>();
  let errorCount = 0;
  let warningCount = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i] ?? "");
    const rawTicker = (cols[tickerIdx] ?? "").trim().toUpperCase().replace(/\.(NS|BO)$/i, "");
    const avgCost = parseNumeric(cols[avgCostIdx]);
    const rawQty = qtyIdx !== -1 ? parseNumeric(cols[qtyIdx]) : null;
    const rawWeight = weightIdx !== -1 ? parseNumeric(cols[weightIdx]) : null;
    const rawBuyDate = buyDateIdx !== -1 ? (cols[buyDateIdx] ?? "").trim() : "";
    const rawSectorCell = sectorIdx !== -1 ? (cols[sectorIdx] ?? "").trim() : "";
    const rawSector =
      rawSectorCell && rawSectorCell !== "-" && rawSectorCell.toLowerCase() !== "n/a"
        ? rawSectorCell
        : "";
    const rawMcap = mcapIdx !== -1 ? normalizeMcap(cols[mcapIdx]) : undefined;

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!rawTicker || !/^[A-Z0-9&-]{1,20}$/.test(rawTicker)) {
      errors.push("Invalid or empty NSE ticker");
    } else if (seenTickers.has(rawTicker)) {
      warnings.push("Duplicate ticker in CSV (later row overrides if imported)");
    }

    if (avgCost === null || avgCost <= 0) {
      errors.push("Avg cost must be > 0");
    }

    let derivedQty = rawQty;
    if (mode === "quantity") {
      if (rawQty === null || rawQty <= 0) {
        errors.push("Quantity must be > 0");
      }
    } else {
      if (rawWeight === null || rawWeight <= 0 || rawWeight > 100) {
        errors.push("Weight % must be between 0 and 100");
      } else if (avgCost !== null && avgCost > 0) {
        const refPrice = prices[rawTicker]?.ltp ?? avgCost;
        if (!prices[rawTicker]?.ltp) {
          warnings.push("No LTP in prices.json; quantity derived from Avg. Price");
        }
        derivedQty = Number(((portfolioCapital * (rawWeight / 100)) / refPrice).toFixed(4));
      }
    }

    let buyDate: string | undefined;
    if (rawBuyDate) {
      if (!isValidIsoDate(rawBuyDate)) {
        errors.push("Buy date must be YYYY-MM-DD");
      } else {
        buyDate = rawBuyDate;
      }
    }

    const catalog = lookupNseMeta(rawTicker);
    const livePrice = prices[rawTicker];
    const sector =
      rawSector || resolveSector(livePrice, catalog?.sector);
    const marketCapBucket: MarketCapBucket =
      rawMcap ?? resolveMarketCapBucket(livePrice, catalog?.marketCapBucket);

    if (!prices[rawTicker]) {
      warnings.push("Ticker not in prices.json yet (prices will show n/a)");
    }

    if (errors.length > 0) errorCount += 1;
    if (warnings.length > 0) warningCount += 1;

    rows.push({
      lineNumber: i + 1,
      ticker: rawTicker,
      avgCost: avgCost ?? 0,
      quantity: derivedQty,
      weightPct: rawWeight,
      buyDate,
      sector,
      marketCapBucket,
      errors,
      warnings,
    });

    if (errors.length === 0 && derivedQty !== null && avgCost !== null) {
      seenTickers.add(rawTicker);
      const existingIndex = validHoldings.findIndex((h) => h.ticker === rawTicker);
      const holding: Holding = {
        ticker: rawTicker,
        name: catalog?.name ?? livePrice?.name ?? undefined,
        sector,
        marketCapBucket,
        quantity: derivedQty,
        avgCost,
        ...(buyDate ? { buyDate } : {}),
      };
      if (existingIndex >= 0) {
        validHoldings[existingIndex] = holding;
      } else {
        validHoldings.push(holding);
      }
    }
  }

  return {
    mode,
    rows,
    validHoldings,
    errorCount,
    warningCount,
    fileErrors,
  };
}

export function generateSampleHoldingsCsv(): string {
  return [
    "ticker,quantity,avg_cost,buy_date,sector,market_cap",
    "TCS,10,3650.00,2024-06-15,IT Services,Large",
    "INFY,25,1480.00,2024-08-01,IT Services,Large",
    "SRF,15,2320.00,2025-01-10,Chemicals,Large",
    "SUNPHARMA,20,1590.00,2025-02-20,Healthcare,Large",
  ].join("\n");
}

export function exportHoldingsCsv(holdings: Holding[]): string {
  const header = "ticker,quantity,avg_cost,buy_date,sector,market_cap";
  const body = holdings.map((h) =>
    [
      h.ticker,
      h.quantity,
      h.avgCost,
      h.buyDate ?? "",
      h.sector ?? "",
      h.marketCapBucket ?? "",
    ].join(","),
  );
  return [header, ...body].join("\n");
}
