import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchDataFile, useAutoRefreshTick } from "../lib/dataClient";
import { formatIstTimestamp, formatSignedPct, isStale } from "../lib/format";
import type { PricesPayload, ReportsPayload } from "../types/data";
import type { Holding } from "../types/portfolio";

interface ReportsPageProps {
  holdings: Holding[];
}

function ratingBadgeClass(rating: string): string {
  const low = rating.toLowerCase();
  if (low.includes("buy") || low.includes("outperform") || low.includes("overweight") || low.includes("accumulate")) {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:border-[#176B50] dark:bg-[#10251F] dark:text-[#20C997]";
  }
  if (low.includes("sell") || low.includes("reduce") || low.includes("underperform") || low.includes("underweight")) {
    return "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:border-[#713047] dark:bg-[#29151E] dark:text-[#F06575]";
  }
  return "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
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
        !`${rep.title} ${rep.broker} ${rep.summary} ${rep.tickers.join(" ")}`.toLowerCase().includes(q)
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
      return `${rep.title} ${rep.broker} ${rep.summary} ${rep.sectors.join(" ")}`.toLowerCase().includes(q);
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
            Filename-filtered institutional reports from @{reports?.channel ?? "EquityResearchReportsbyMWIZ"} — portfolio stocks and macro/sector coverage retained, rest discarded.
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
              <p className="mt-1 font-normal">
                Run <code>python scripts/telegram_session.py</code> locally to create <code>TELEGRAM_SESSION</code>, add{" "}
                <code>TELEGRAM_API_ID</code>, <code>TELEGRAM_API_HASH</code>, and <code>TELEGRAM_SESSION</code> to GitHub Actions Secrets, then trigger <strong>Actions → Telegram Research Reports</strong>.
              </p>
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
                  <article key={rep.id} className="saas-card space-y-2.5 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-md bg-[#1B1A45] px-2 py-0.5 text-[10px] font-semibold text-[#8585F5]">
                        {rep.scope}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-[#A0AEC0] num-tabular">
                        {rep.broker} · {rep.report_date}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                      {rep.title}
                    </h3>
                    <p className="font-normal leading-relaxed text-slate-600 dark:text-[#A0AEC0]">
                      {rep.summary}
                    </p>
                    {rep.key_takeaways.length > 0 ? (
                      <ul className="space-y-1 text-slate-700 dark:text-[#E8EDF5]">
                        {rep.key_takeaways.map((pt) => (
                          <li key={pt}>• {pt}</li>
                        ))}
                      </ul>
                    ) : null}
                    {rep.market_implication ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                        <strong className="font-medium text-slate-900 dark:text-[#E8EDF5]">Implication:</strong>{" "}
                        {rep.market_implication}
                      </div>
                    ) : null}
                    {rep.sectors.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rep.sectors.map((sec) => (
                          <span
                            key={sec}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]"
                          >
                            {sec}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </article>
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
                  const upsidePct =
                    rep.target_price !== null && ltp !== null && ltp > 0
                      ? ((rep.target_price - ltp) / ltp) * 100
                      : null;

                  return (
                    <article key={rep.id} className="saas-card space-y-2.5 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {rep.tickers.map((t) => (
                            <Link
                              key={t}
                              to={`/stock/${t}`}
                              className="rounded-md bg-[#1B1A45] px-2 py-0.5 font-semibold text-[#8585F5] hover:text-[#9292FF]"
                            >
                              {t}
                            </Link>
                          ))}
                          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${ratingBadgeClass(rep.rating)}`}>
                            {rep.rating}
                          </span>
                          {rep.target_price !== null ? (
                            <span className="font-semibold text-slate-800 dark:text-[#E8EDF5] num-tabular">
                              TP ₹{rep.target_price.toLocaleString("en-IN")}
                              {upsidePct !== null ? (
                                <span
                                  className={`ml-1.5 ${
                                    upsidePct >= 0
                                      ? "text-emerald-600 dark:text-[#20C997]"
                                      : "text-red-600 dark:text-[#F06575]"
                                  }`}
                                >
                                  ({formatSignedPct(upsidePct)})
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-[#A0AEC0] num-tabular">
                          {rep.broker} · {rep.report_date}
                        </span>
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                        {rep.title}
                      </h3>
                      <p className="font-normal leading-relaxed text-slate-600 dark:text-[#A0AEC0]">
                        {rep.summary}
                      </p>

                      {rep.key_points.length > 0 ? (
                        <ul className="space-y-1 text-slate-700 dark:text-[#E8EDF5]">
                          {rep.key_points.map((pt) => (
                            <li key={pt}>• {pt}</li>
                          ))}
                        </ul>
                      ) : null}

                      {(rep.catalysts.length > 0 || rep.risks.length > 0) ? (
                        <div className="grid gap-2 pt-1 sm:grid-cols-2">
                          {rep.catalysts.length > 0 ? (
                            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-slate-700 dark:border-[#176B50]/60 dark:bg-[#10251F]/60 dark:text-[#E8EDF5]">
                              <div className="font-semibold text-emerald-700 dark:text-[#20C997]">Catalysts</div>
                              <ul className="mt-1 space-y-0.5">
                                {rep.catalysts.map((c) => (
                                  <li key={c}>• {c}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                          {rep.risks.length > 0 ? (
                            <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[11px] text-slate-700 dark:border-[#713047]/60 dark:bg-[#29151E]/60 dark:text-[#E8EDF5]">
                              <div className="font-semibold text-rose-700 dark:text-[#F06575]">Risks</div>
                              <ul className="mt-1 space-y-0.5">
                                {rep.risks.map((rk) => (
                                  <li key={rk}>• {rk}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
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
