import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { KpiCards } from "../components/KpiCards";
import { analyzePortfolio, type EnrichedHolding } from "../lib/analytics/portfolio";
import {
  exportHoldingsCsv,
  generateSampleHoldingsCsv,
  parseHoldingsCsv,
} from "../lib/csv/holdingsCsv";
import { fetchDataFile } from "../lib/dataClient";
import { formatInr, formatSignedPct, resolveMarketCapBucket, resolveSector } from "../lib/format";
import { lookupNseMeta } from "../lib/metadata/nseCatalog";
import { loadCapitalHint, saveCapitalHint } from "../lib/storage/holdings";
import type { PricesPayload } from "../types/data";
import type { Holding, NumberScale } from "../types/portfolio";

interface PortfolioPageProps {
  holdings: Holding[];
  onChangeHoldings: (next: Holding[]) => void;
  numberScale: NumberScale;
}

type SortKey =
  | "ticker"
  | "sector"
  | "quantity"
  | "avgCost"
  | "ltp"
  | "currentValue"
  | "weightPct"
  | "dayChangePct"
  | "pnl"
  | "pnlPct"
  | "xirrPct";

function sortValue(row: EnrichedHolding, key: SortKey): number | string {
  switch (key) {
    case "ticker":
      return row.ticker;
    case "sector":
      return row.sector;
    case "quantity":
      return row.holding.quantity;
    case "avgCost":
      return row.holding.avgCost;
    case "ltp":
      return row.ltp ?? -Infinity;
    case "currentValue":
      return row.currentValue ?? row.investedValue;
    case "weightPct":
      return row.weightPct ?? -Infinity;
    case "dayChangePct":
      return row.dayChangePct ?? -Infinity;
    case "pnl":
      return row.pnl ?? -Infinity;
    case "pnlPct":
      return row.pnlPct ?? -Infinity;
    case "xirrPct":
      return row.xirrPct ?? -Infinity;
  }
}

function pnlTone(val: number | null): string {
  if (val === null) return "text-[#787164] dark:text-[#8f897d]";
  return val >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
}

function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PortfolioPage({
  holdings,
  onChangeHoldings,
  numberScale,
}: PortfolioPageProps) {
  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("weightPct");
  const [sortAsc, setSortAsc] = useState(false);

  const [csvText, setCsvText] = useState("");
  const [capitalHint, setCapitalHint] = useState<number>(() => loadCapitalHint());
  const [showImport, setShowImport] = useState(holdings.length === 0);

  // Quick manual add state
  const [manualTicker, setManualTicker] = useState("");
  const [manualQty, setManualQty] = useState("");
  const [manualCost, setManualCost] = useState("");
  const [manualDate, setManualDate] = useState("");
  const [copiedWatchlist, setCopiedWatchlist] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchDataFile<PricesPayload>("prices.json").then((res) => {
      if (active && res.data) setPrices(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveCapitalHint(capitalHint);
  }, [capitalHint]);

  const priceItems = prices?.items ?? {};

  const { rows, summary } = useMemo(
    () => analyzePortfolio(holdings, priceItems, prices?.as_of),
    [holdings, priceItems, prices?.as_of],
  );

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      const cmp =
        typeof av === "string" && typeof bv === "string"
          ? av.localeCompare(bv)
          : Number(av) - Number(bv);
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortAsc]);

  const preview = useMemo(() => {
    if (!csvText.trim()) return null;
    return parseHoldingsCsv(csvText, {
      portfolioCapital: capitalHint,
      prices: priceItems,
    });
  }, [csvText, capitalHint, priceItems]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === "ticker" || key === "sector");
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleApplyImport = (mode: "replace" | "merge") => {
    if (!preview || preview.validHoldings.length === 0) return;
    if (mode === "replace") {
      onChangeHoldings(preview.validHoldings);
    } else {
      const map = new Map<string, Holding>();
      for (const h of holdings) map.set(h.ticker.toUpperCase(), h);
      for (const h of preview.validHoldings) map.set(h.ticker.toUpperCase(), h);
      onChangeHoldings(Array.from(map.values()));
    }
    setCsvText("");
    setShowImport(false);
  };

  const handleManualAdd = (e: FormEvent) => {
    e.preventDefault();
    const ticker = manualTicker.trim().toUpperCase();
    const quantity = Number(manualQty);
    const avgCost = Number(manualCost);
    if (!ticker || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(avgCost) || avgCost <= 0) {
      return;
    }
    const meta = lookupNseMeta(ticker);
    const nextHolding: Holding = {
      ticker,
      name: meta?.name ?? priceItems[ticker]?.name ?? undefined,
      sector: resolveSector(priceItems[ticker], meta?.sector),
      marketCapBucket: resolveMarketCapBucket(priceItems[ticker], meta?.marketCapBucket),
      quantity,
      avgCost,
      ...(manualDate.trim() ? { buyDate: manualDate.trim() } : {}),
    };
    const filtered = holdings.filter((h) => h.ticker.toUpperCase() !== ticker);
    onChangeHoldings([...filtered, nextHolding]);
    setManualTicker("");
    setManualQty("");
    setManualCost("");
    setManualDate("");
  };

  const handleDelete = (ticker: string) => {
    onChangeHoldings(holdings.filter((h) => h.ticker.toUpperCase() !== ticker.toUpperCase()));
  };

  const sortHeader = (label: string, key: SortKey, right = false) => (
    <th className={`px-3 py-2.5 ${right ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={() => handleSort(key)}
        className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider hover:text-champagne-700 dark:hover:text-champagne-300"
      >
        <span>{label}</span>
        {sortKey === key ? <span>{sortAsc ? "▲" : "▼"}</span> : null}
      </button>
    </th>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8e2d6] pb-3 dark:border-[#20242e]">
        <div>
          <h1 className="font-serif text-2xl tracking-tight text-[#1a1815] dark:text-[#f2ede3]">
            Portfolio Holdings
          </h1>
          <p className="text-xs text-[#645d52] dark:text-[#9c968a]">
            Stored strictly in browser localStorage. Never uploaded or committed to GitHub.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="lux-btn-primary font-mono"
          >
            {showImport ? "Hide CSV Import" : "Import CSV"}
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile("sample_holdings.csv", generateSampleHoldingsCsv())}
            className="lux-btn-secondary font-mono"
          >
            Sample CSV
          </button>
          <button
            type="button"
            disabled={holdings.length === 0}
            onClick={() => downloadTextFile("portfolio_export.csv", exportHoldingsCsv(holdings))}
            className="lux-btn-secondary font-mono"
          >
            Export CSV
          </button>
          {holdings.length > 0 ? (
            <button
              type="button"
              onClick={() => onChangeHoldings([])}
              className="rounded-lg border border-red-500/40 px-2.5 py-1.5 font-mono text-xs text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
            >
              Clear Local
            </button>
          ) : null}
        </div>
      </div>

      {holdings.length > 0 ? <KpiCards summary={summary} numberScale={numberScale} /> : null}

      {summary.unpricedTickers.length > 0 && prices ? (
        <section className="lux-panel border-champagne-600/35 px-4 py-3 text-xs dark:border-champagne-500/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono font-semibold text-champagne-700 dark:text-champagne-300">
                Unlisted Tickers ({summary.unpricedTickers.length}):{" "}
              </span>
              <span className="font-mono text-[#2c2821] dark:text-[#e2ddd2]">
                {summary.unpricedTickers.join(", ")}
              </span>
              <p className="mt-0.5 text-[11px] text-[#645d52] dark:text-[#9c968a]">
                Add only the ticker symbol(s) to{" "}
                <code>pipeline/config/watchlist.json</code> and run Data Refresh to auto-fetch live price, sector, ₹ Cr market cap &amp; AMFI category.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const snippet = summary.unpricedTickers
                  .map((t) => `    { "ticker": "${t}" }`)
                  .join(",\n");
                void navigator.clipboard?.writeText(snippet);
                setCopiedWatchlist(true);
              }}
              className="lux-btn-secondary font-mono text-[11px]"
            >
              {copiedWatchlist ? "Copied JSON ✓" : "Copy Watchlist Entries"}
            </button>
          </div>
        </section>
      ) : null}

      {showImport ? (
        <section className="lux-panel space-y-3.5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
                CSV Import &amp; Preview
              </h2>
              <p className="mt-1 text-xs text-[#645d52] dark:text-[#9c968a]">
                Supports standard holdings CSV (<code>ticker,quantity,avg_cost,buy_date</code>) and allocation CSV (<code>Name,Avg. Price,%</code>).
              </p>
            </div>
            <label className="lux-btn-secondary cursor-pointer font-mono">
              Choose .CSV File
              <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
            </label>
          </div>

          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"Name,Avg. Price,\nTCS,3650.00,12.50%\nINFY,1480.00,10.00%"}
            className="lux-input w-full p-3 font-mono text-xs"
          />

          {preview ? (
            <div className="space-y-3">
              <div className="lux-panel-soft flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3 font-mono">
                  <span>
                    Detected: <strong className="text-champagne-700 dark:text-champagne-300">{preview.mode}</strong>
                  </span>
                  <span>Valid rows: {preview.validHoldings.length}</span>
                  {preview.errorCount > 0 ? (
                    <span className="text-red-500">Errors: {preview.errorCount}</span>
                  ) : null}
                  {preview.warningCount > 0 ? (
                    <span className="text-amber-500">Warnings: {preview.warningCount}</span>
                  ) : null}
                </div>

                {preview.mode === "allocation" ? (
                  <label className="flex items-center gap-2 font-mono text-xs">
                    <span className="text-[#645d52] dark:text-[#9c968a]">Total Capital (₹):</span>
                    <input
                      type="number"
                      min={1000}
                      step={10000}
                      value={capitalHint}
                      onChange={(e) => setCapitalHint(Number(e.target.value) || 1_000_000)}
                      className="lux-input w-32 py-1 text-right text-xs"
                    />
                  </label>
                ) : null}
              </div>

              {preview.fileErrors.length > 0 ? (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
                  {preview.fileErrors.map((err) => (
                    <div key={err}>{err}</div>
                  ))}
                </div>
              ) : null}

              {preview.rows.length > 0 ? (
                <div className="max-h-56 overflow-auto rounded-lg border border-[#e3ddd1] dark:border-[#232732]">
                  <table className="w-full border-collapse text-left font-mono text-[11px]">
                    <thead className="bg-alabaster-100 text-[#645d52] dark:bg-obsidian-950 dark:text-[#8c877c]">
                      <tr>
                        <th className="px-2.5 py-2">Line</th>
                        <th className="px-2.5 py-2">Ticker</th>
                        <th className="px-2.5 py-2 text-right">Qty</th>
                        <th className="px-2.5 py-2 text-right">Avg Cost</th>
                        <th className="px-2.5 py-2">Sector</th>
                        <th className="px-2.5 py-2">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ece6da] dark:divide-[#1c202a]">
                      {preview.rows.map((row) => (
                        <tr key={`${row.lineNumber}-${row.ticker}`}>
                          <td className="px-2.5 py-1.5 text-[#8c877c]">{row.lineNumber}</td>
                          <td className="px-2.5 py-1.5 font-semibold">{row.ticker || "n/a"}</td>
                          <td className="px-2.5 py-1.5 text-right num-tabular">
                            {row.quantity !== null ? row.quantity.toFixed(2) : "n/a"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right num-tabular">
                            {row.avgCost.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-1.5">{row.sector}</td>
                          <td className="px-2.5 py-1.5">
                            {row.errors.length > 0 ? (
                              <span className="text-red-500">{row.errors.join("; ")}</span>
                            ) : row.warnings.length > 0 ? (
                              <span className="text-amber-500">{row.warnings.join("; ")}</span>
                            ) : (
                              <span className="text-champagne-700 dark:text-champagne-300">ok</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={preview.validHoldings.length === 0}
                  onClick={() => handleApplyImport("replace")}
                  className="lux-btn-primary font-mono"
                >
                  Replace Portfolio ({preview.validHoldings.length})
                </button>
                <button
                  type="button"
                  disabled={preview.validHoldings.length === 0}
                  onClick={() => handleApplyImport("merge")}
                  className="lux-btn-secondary font-mono"
                >
                  Merge / Update Existing
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="lux-panel overflow-hidden">
        <div className="border-b border-[#e8e2d6] px-5 py-3 dark:border-[#20242e]">
          <form onSubmit={handleManualAdd} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="lux-eyebrow font-mono">
              Quick Add:
            </span>
            <input
              type="text"
              placeholder="Ticker (e.g. TCS)"
              value={manualTicker}
              onChange={(e) => setManualTicker(e.target.value)}
              className="lux-input w-32 py-1 font-mono text-xs uppercase"
            />
            <input
              type="number"
              step="any"
              min="0"
              placeholder="Qty"
              value={manualQty}
              onChange={(e) => setManualQty(e.target.value)}
              className="lux-input w-24 py-1 font-mono text-xs"
            />
            <input
              type="number"
              step="any"
              min="0"
              placeholder="Avg Cost"
              value={manualCost}
              onChange={(e) => setManualCost(e.target.value)}
              className="lux-input w-28 py-1 font-mono text-xs"
            />
            <input
              type="date"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className="lux-input py-1 font-mono text-xs"
            />
            <button
              type="submit"
              className="rounded-lg border border-champagne-600/40 bg-champagne-500/12 px-3 py-1 font-mono text-xs font-medium text-champagne-700 transition hover:bg-champagne-500/20 dark:border-champagne-500/40 dark:text-champagne-300"
            >
              Add / Update
            </button>
          </form>
        </div>

        {sortedRows.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-[#787164] dark:text-[#8f897d]">
            No holdings in localStorage yet. Import a CSV above, download the sample CSV, or add a ticker manually.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e8e2d6] text-[#787164] dark:border-[#20242e] dark:text-[#8c877c]">
                  {sortHeader("Ticker", "ticker")}
                  {sortHeader("Sector", "sector")}
                  {sortHeader("Qty", "quantity", true)}
                  {sortHeader("Avg Cost", "avgCost", true)}
                  {sortHeader("LTP", "ltp", true)}
                  {sortHeader("Value", "currentValue", true)}
                  {sortHeader("Wt %", "weightPct", true)}
                  {sortHeader("1D %", "dayChangePct", true)}
                  {sortHeader("P&L", "pnl", true)}
                  {sortHeader("P&L %", "pnlPct", true)}
                  {sortHeader("XIRR", "xirrPct", true)}
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ece6da] dark:divide-[#1c202a]">
                {sortedRows.map((row) => (
                  <tr key={row.ticker} className="transition-colors hover:bg-alabaster-100/70 dark:hover:bg-obsidian-850/70">
                    <td className="px-3 py-2.5 font-mono font-semibold">
                      <Link
                        to={`/stock/${row.ticker}`}
                        className="text-champagne-700 hover:underline dark:text-champagne-300"
                      >
                        {row.ticker}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-[#5c5549] dark:text-[#9c968a]">{row.sector}</td>
                    <td className="px-3 py-2.5 text-right font-mono num-tabular">
                      {row.holding.quantity.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono num-tabular">
                      {formatInr(row.holding.avgCost, "exact")}
                    </td>
                    <td
                      title={row.priceReason ?? undefined}
                      className="px-3 py-2.5 text-right font-mono num-tabular"
                    >
                      {formatInr(row.ltp, "exact", row.priceReason ? "no LTP" : undefined)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono num-tabular">
                      {formatInr(row.currentValue, numberScale, row.priceReason ? "no LTP" : undefined)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono num-tabular">
                      {row.weightPct !== null ? `${row.weightPct.toFixed(2)}%` : "n/a"}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono num-tabular ${pnlTone(row.dayChangePct)}`}>
                      {formatSignedPct(row.dayChangePct)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono num-tabular ${pnlTone(row.pnl)}`}>
                      {formatInr(row.pnl, numberScale)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-mono num-tabular ${pnlTone(row.pnlPct)}`}>
                      {formatSignedPct(row.pnlPct)}
                    </td>
                    <td
                      title={row.xirrReason ?? undefined}
                      className={`px-3 py-2.5 text-right font-mono num-tabular ${pnlTone(row.xirrPct)}`}
                    >
                      {row.xirrPct !== null ? `${row.xirrPct.toFixed(1)}%` : "n/a"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(row.ticker)}
                        aria-label={`Remove ${row.ticker}`}
                        className="font-mono text-[11px] text-[#8c877c] transition hover:text-red-500"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
