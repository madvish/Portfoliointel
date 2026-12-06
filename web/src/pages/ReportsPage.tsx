import { useEffect, useMemo, useState } from "react";
import { MacroReportCard, StockReportCard } from "../components/ResearchReportCards";
import { fetchDataFile, useAutoRefreshTick } from "../lib/dataClient";
import { formatIstTimestamp, isStale } from "../lib/format";
import type { PricesPayload, ReportsPayload } from "../types/data";
import type { Holding } from "../types/portfolio";

interface ReportsPageProps {
  holdings: Holding[];
}

export function ReportsPage({ holdings }: ReportsPageProps) {
  const [reports, setReports] = useState<ReportsPayload | null>(null);
  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedTicker, setSelectedTicker] = useState("ALL");
  const [holdingsOnly, setHoldingsOnly] = useState(false);
  const refreshTick = useAutoRefreshTick();

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<ReportsPayload>("reports.json"),
      fetchDataFile<PricesPayload>("prices.json"),
    ]).then(([rRes, pRes]) => {
      if (!active) return;
      setReports(rRes.data);
      setError(rRes.error);
      setPrices(pRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const holdingTickers = useMemo(
    () => new Set(holdings.map((h) => h.ticker.trim().toUpperCase())),
    [holdings],
  );

  const priceMap = prices?.items ?? {};

  const availableTickers = useMemo(() => {
    const s = new Set<string>();
    for (const rep of reports?.stock_reports ?? []) {
      for (const t of rep.tickers) s.add(t);
    }
    return Array.from(s).sort();
  }, [reports]);

  const filteredStockReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (reports?.stock_reports ?? []).filter((rep) => {
      if (selectedTicker !== "ALL" && !rep.tickers.includes(selectedTicker)) return false;
      if (holdingsOnly && !rep.tickers.some((t) => holdingTickers.has(t))) return false;
      if (
        q &&
        !`${rep.title} ${rep.broker} ${rep.summary} ${rep.detailed_summary ?? ""} ${rep.tickers.join(" ")}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [reports, search, selectedTicker, holdingsOnly, holdingTickers]);

  const filteredMacroReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (reports?.macro_reports ?? []).filter((rep) => {
      if (!q) return true;
      return `${rep.title} ${rep.broker} ${rep.summary} ${rep.detailed_summary ?? ""} ${rep.sectors.join(" ")}`.toLowerCase().includes(q);
    });
  }, [reports, search]);

  const stale = !reports || isStale(reports.as_of, reports.freshness);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-[#263149]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
            Sell-Side Research PDFs
          </h1>
          <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Filename-filtered institutional reports from @{reports?.channel ?? "EquityResearchReportsbyMWIZ"} (last{" "}
            {reports?.stats?.lookback_days ?? 90} days) — portfolio stocks and macro/sector coverage retained, rest discarded.
          </p>
        </div>
        {reports ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#A0AEC0]">
            {stale ? (
              <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                STALE
              </span>
            ) : null}
            <span className="num-tabular">as_of: {formatIstTimestamp(reports.as_of)}</span>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
          Loading sell-side research reports...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs font-medium text-red-600 dark:text-[#F06575]">
          {error}
        </div>
      ) : (
        <>
          {reports?.reason ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
              <div className="font-semibold">Telegram PDF Scanner Notice: {reports.reason}</div>
              {reports.reason.toLowerCase().includes("missing") ? (
                <p className="mt-1 font-normal">
                  Run <code>python scripts/telegram_session.py</code> locally to create <code>TELEGRAM_SESSION</code>, add{" "}
                  <code>TELEGRAM_API_ID</code>, <code>TELEGRAM_API_HASH</code>, and <code>TELEGRAM_SESSION</code> to GitHub Actions Secrets, then trigger <strong>Actions → Telegram Research Reports</strong>.
                </p>
              ) : (
                <p className="mt-1 font-normal">
                  Showing last good snapshot (if any). Check the workflow log under <strong>Actions → Telegram Research Reports</strong> and re-run to retry.
                </p>
              )}
            </div>
          ) : null}

          <section className="grid gap-3 sm:grid-cols-4">
            <div className="saas-card p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                Last Scan Posts
              </div>
              <div className="mt-1 text-lg font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                {reports?.stats?.scanned ?? 0}
              </div>
            </div>
            <div className="saas-card p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                Discarded (Off-Watchlist)
              </div>
              <div className="mt-1 text-lg font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                {reports?.stats?.discarded ?? 0}
              </div>
            </div>
            <div className="saas-card p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                Stock Reports Retained
              </div>
              <div className="mt-1 text-lg font-semibold text-[#8585F5] num-tabular">
                {reports?.stock_reports?.length ?? 0}
              </div>
            </div>
            <div className="saas-card p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                Macro &amp; Sector Reports
              </div>
              <div className="mt-1 text-lg font-semibold text-emerald-600 dark:text-[#20C997] num-tabular">
                {reports?.macro_reports?.length ?? 0}
              </div>
            </div>
          </section>

          <section className="saas-card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search broker, title, thesis..."
              className="saas-input px-3 py-2 text-xs lg:col-span-2"
            />
            <select
              aria-label="Filter stock ticker"
              value={selectedTicker}
              onChange={(e) => setSelectedTicker(e.target.value)}
              className="saas-select px-3 py-2 text-xs"
            >
              <option value="ALL">All Watchlist Tickers</option>
              {availableTickers.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <label className="saas-card-subtle flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#E8EDF5]">
              <input
                type="checkbox"
                checked={holdingsOnly}
                onChange={(e) => setHoldingsOnly(e.target.checked)}
                className="accent-[#8585F5]"
              />
              My Holdings Only
            </label>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Macro &amp; Sector Happenings ({filteredMacroReports.length})
            </h2>
            {filteredMacroReports.length === 0 ? (
              <div className="saas-card p-4 text-xs text-slate-500 dark:text-[#A0AEC0]">
                No macro or sector reports available yet.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredMacroReports.map((rep) => (
                  <MacroReportCard
                    key={rep.id}
                    report={rep}
                    channel={reports?.channel ?? "EquityResearchReportsbyMWIZ"}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Portfolio &amp; Watchlist Stock Coverage ({filteredStockReports.length})
            </h2>
            {filteredStockReports.length === 0 ? (
              <div className="saas-card p-4 text-xs text-slate-500 dark:text-[#A0AEC0]">
                No matching portfolio stock reports yet.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredStockReports.map((rep) => {
                  const primaryTicker = rep.tickers[0];
                  const ltp = primaryTicker ? priceMap[primaryTicker]?.ltp ?? null : null;
                  return (
                    <StockReportCard
                      key={rep.id}
                      report={rep}
                      ltp={ltp}
                      channel={reports?.channel ?? "EquityResearchReportsbyMWIZ"}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
