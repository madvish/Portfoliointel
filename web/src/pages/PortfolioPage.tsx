import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { KpiCards } from "../components/KpiCards";
import { analyzePortfolio, type EnrichedHolding } from "../lib/analytics/portfolio";
import {
  exportHoldingsCsv,
  generateSampleHoldingsCsv,
  parseHoldingsCsv,
} from "../lib/csv/holdingsCsv";
import { fetchDataFile, useAutoRefreshTick } from "../lib/dataClient";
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
  if (val === null) return "text-slate-500 dark:text-[#A0AEC0]";
  return val >= 0 ? "text-emerald-600 dark:text-[#20C997]" : "text-red-600 dark:text-[#F06575]";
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
  const refreshTick = useAutoRefreshTick();

  useEffect(() => {
    let active = true;
    void fetchDataFile<PricesPayload>("prices.json").then((res) => {
      if (active && res.data) setPrices(res.data);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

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
        className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider hover:text-[#8585F5]"
      >
        <span>{label}</span>
        {sortKey === key ? <span>{sortAsc ? "▲" : "▼"}</span> : null}
      </button>
    </th>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5 dark:border-[#263149]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
            Portfolio Holdings
          </h1>
          <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Stored strictly in browser localStorage. Never uploaded or committed to GitHub.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="saas-btn-primary"
          >
            {showImport ? "Hide CSV Import" : "Import CSV"}
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile("sample_holdings.csv", generateSampleHoldingsCsv())}
            className="saas-btn-secondary"
          >
            Sample CSV
          </button>
          <button
            type="button"
            disabled={holdings.length === 0}
            onClick={() => downloadTextFile("portfolio_export.csv", exportHoldingsCsv(holdings))}
            className="saas-btn-secondary"
          >
            Export CSV
          </button>
          {holdings.length > 0 ? (
            <button
              type="button"
              onClick={() => onChangeHoldings([])}
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-600 hover:text-white dark:text-[#F06575] dark:hover:text-white"
            >
              Clear Local
            </button>
          ) : null}
        </div>
      </div>

      {holdings.length > 0 ? <KpiCards summary={summary} numberScale={numberScale} /> : null}

      {summary.unpricedTickers.length > 0 && prices ? (
        <section className="saas-card border-[#8585F5]/30 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-[#8585F5]">
                Unlisted Tickers ({summary.unpricedTickers.length}):{" "}
              </span>
              <span className="font-semibold text-slate-900 dark:text-[#E8EDF5]">
                {summary.unpricedTickers.join(", ")}
              </span>
              <p className="mt-0.5 text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0]">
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
              className="saas-btn-secondary text-[11px]"
            >
              {copiedWatchlist ? "Copied JSON ✓" : "Copy Watchlist Entries"}
            </button>
          </div>
        </section>
      ) : null}

      {showImport ? (
        <section className="saas-card space-y-3.5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                CSV Import &amp; Preview
              </h2>
              <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                Supports standard holdings CSV (<code>ticker,quantity,avg_cost,buy_date</code>) and allocation CSV (<code>Name,Avg. Price,%</code>).
              </p>
            </div>
            <label className="saas-btn-secondary cursor-pointer">
              Choose .CSV File
              <input type="file" accept=".csv,text/csv" onChange={handleFileChange} className="hidden" />
            </label>
          </div>

          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"Name,Avg. Price,\nTCS,3650.00,12.50%\nINFY,1480.00,10.00%"}
            className="saas-input w-full p-3 text-xs"
          />

          {preview ? (
            <div className="space-y-3">
              <div className="saas-card-subtle flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-slate-600 dark:text-[#A0AEC0]">
                    Detected: <strong className="font-semibold text-[#8585F5]">{preview.mode}</strong>
                  </span>
                  <span className="text-slate-700 dark:text-[#E8EDF5]">Valid rows: {preview.validHoldings.length}</span>
                  {preview.errorCount > 0 ? (
                    <span className="font-medium text-red-600 dark:text-[#F06575]">Errors: {preview.errorCount}</span>
                  ) : null}
                  {preview.warningCount > 0 ? (
                    <span className="font-medium text-amber-600 dark:text-amber-400">Warnings: {preview.warningCount}</span>
                  ) : null}
                </div>

                {preview.mode === "allocation" ? (
                  <label className="flex items-center gap-2 text-xs">
                    <span className="font-medium text-slate-500 dark:text-[#A0AEC0]">Total Capital (₹):</span>
                    <input
                      type="number"
                      min={1000}
                      step={10000}
                      value={capitalHint}
                      onChange={(e) => setCapitalHint(Number(e.target.value) || 1_000_000)}
                      className="saas-input w-32 py-1 text-right text-xs"
                    />
                  </label>
                ) : null}
              </div>

              {preview.fileErrors.length > 0 ? (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs font-medium text-red-600 dark:text-[#F06575]">
                  {preview.fileErrors.map((err) => (
                    <div key={err}>{err}</div>
                  ))}
                </div>
              ) : null}

              {preview.rows.length > 0 ? (
                <div className="max-h-56 overflow-auto rounded-lg border border-slate-200 dark:border-[#263149]">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                      <tr>
                        <th className="px-2.5 py-2 font-medium uppercase">Line</th>
                        <th className="px-2.5 py-2 font-medium uppercase">Ticker</th>
                        <th className="px-2.5 py-2 text-right font-medium uppercase">Qty</th>
                        <th className="px-2.5 py-2 text-right font-medium uppercase">Avg Cost</th>
                        <th className="px-2.5 py-2 font-medium uppercase">Sector</th>
                        <th className="px-2.5 py-2 font-medium uppercase">Validation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                      {preview.rows.map((row) => (
                        <tr key={`${row.lineNumber}-${row.ticker}`}>
                          <td className="px-2.5 py-1.5 text-slate-400 dark:text-[#A0AEC0]">{row.lineNumber}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-slate-900 dark:text-[#E8EDF5]">{row.ticker || "n/a"}</td>
                          <td className="px-2.5 py-1.5 text-right font-semibold num-tabular">
                            {row.quantity !== null ? row.quantity.toFixed(2) : "n/a"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-semibold num-tabular">
                            {row.avgCost.toFixed(2)}
                          </td>
                          <td className="px-2.5 py-1.5 font-normal text-slate-600 dark:text-[#A0AEC0]">{row.sector}</td>
                          <td className="px-2.5 py-1.5">
                            {row.errors.length > 0 ? (
                              <span className="font-medium text-red-600 dark:text-[#F06575]">{row.errors.join("; ")}</span>
                            ) : row.warnings.length > 0 ? (
                              <span className="font-medium text-amber-600 dark:text-amber-400">{row.warnings.join("; ")}</span>
                            ) : (
                              <span className="font-medium text-[#8585F5]">ok</span>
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
                  className="saas-btn-primary"
                >
                  Replace Portfolio ({preview.validHoldings.length})
                </button>
                <button
                  type="button"
                  disabled={preview.validHoldings.length === 0}
                  onClick={() => handleApplyImport("merge")}
                  className="saas-btn-secondary"
                >
                  Merge / Update Existing
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="saas-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-[#263149]">
          <form onSubmit={handleManualAdd} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="saas-eyebrow mr-1">
              Quick Add:
            </span>
            <input
              type="text"
              placeholder="Ticker (e.g. TCS)"
              value={manualTicker}
              onChange={(e) => setManualTicker(e.target.value)}
              className="saas-input w-32 py-1 text-xs uppercase"
            />
            <input
              type="number"
              step="any"
              min="0"
              placeholder="Qty"
              value={manualQty}
              onChange={(e) => setManualQty(e.target.value)}
              className="saas-input w-24 py-1 text-xs"
            />
            <input
              type="number"
              step="any"
              min="0"
              placeholder="Avg Cost"
              value={manualCost}
              onChange={(e) => setManualCost(e.target.value)}
              className="saas-input w-28 py-1 text-xs"
            />
            <input
              type="date"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className="saas-input py-1 text-xs"
            />
            <button
              type="submit"
              className="saas-btn-primary py-1 text-xs"
            >
              Add / Update
            </button>
          </form>
        </div>

        {sortedRows.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            No holdings in localStorage yet. Import a CSV above, download the sample CSV, or add a ticker manually.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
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
              <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                {sortedRows.map((row) => (
                  <tr key={row.ticker} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#182238]/60">
                    <td className="px-3 py-2.5 font-semibold">
                      <Link
                        to={`/stock/${row.ticker}`}
                        className="text-[#8585F5] hover:text-[#9292FF] hover:underline"
                      >
                        {row.ticker}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 font-normal text-slate-600 dark:text-[#A0AEC0]">{row.sector}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-[#E8EDF5] num-tabular">
                      {row.holding.quantity.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-[#E8EDF5] num-tabular">
                      {formatInr(row.holding.avgCost, "exact")}
                    </td>
                    <td
                      title={row.priceReason ?? undefined}
                      className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular"
                    >
                      {formatInr(row.ltp, "exact", row.priceReason ? "no LTP" : undefined)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                      {formatInr(row.currentValue, numberScale, row.priceReason ? "no LTP" : undefined)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-[#E8EDF5] num-tabular">
                      {row.weightPct !== null ? `${row.weightPct.toFixed(2)}%` : "n/a"}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${pnlTone(row.dayChangePct)}`}>
                      {formatSignedPct(row.dayChangePct)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${pnlTone(row.pnl)}`}>
                      {formatInr(row.pnl, numberScale)}
                    </td>
                    <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${pnlTone(row.pnlPct)}`}>
                      {formatSignedPct(row.pnlPct)}
                    </td>
                    <td
                      title={row.xirrReason ?? undefined}
                      className={`px-3 py-2.5 text-right font-semibold num-tabular ${pnlTone(row.xirrPct)}`}
                    >
                      {row.xirrPct !== null ? `${row.xirrPct.toFixed(1)}%` : "n/a"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(row.ticker)}
                        aria-label={`Remove ${row.ticker}`}
                        className="text-[11px] text-slate-400 transition hover:text-red-600 dark:text-[#A0AEC0] dark:hover:text-[#F06575]"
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
