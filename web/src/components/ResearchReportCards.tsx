import { useState } from "react";
import { Link } from "react-router-dom";
import { formatInr, formatIstTimestamp, formatSignedPct } from "../lib/format";
import type { MacroResearchReport, StockResearchReport } from "../types/data";

function splitToActionPointers(raw: string | undefined, extraLists: Array<string[] | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const pushPoint = (candidate: string) => {
    const clean = candidate
      .replace(/ALL\s+FINANCIAL\s+NEWS\s+PAPER'?S.*?MarketsZon[^•\n]*/gi, " ")
      .replace(/Intentionally\s+Left\s+Blank/gi, " ")
      .replace(/Tel\s*:\s*\+?\d[\d\s\-()]{6,}/gi, " ")
      .replace(/(?:E-?mail|Email)\s*:\s*\S+@\S+/gi, " ")
      .replace(/^[•▪►❖✔\-\*\s]+/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (clean.length < 15) return;
    const key = clean.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 60);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  const text = (raw ?? "").trim();
  if (text) {
    const lineOrBulletParts = text.split(/\n+|\s*[•▪►❖✔]\s*/);
    for (const part of lineOrBulletParts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      // If a long narrative block was passed without line breaks, split cleanly into sentence pointers
      if (trimmed.length > 260 && !trimmed.startsWith("-")) {
        for (const sent of trimmed.split(/(?<=[.!?])\s+(?=[A-Z0-9~])/)) {
          pushPoint(sent);
        }
      } else {
        pushPoint(trimmed);
      }
    }
  }

  for (const lst of extraLists) {
    for (const item of lst ?? []) {
      pushPoint(item);
    }
  }

  return out;
}

export function ratingBadgeClass(rating: string): string {
  const low = rating.toLowerCase();
  if (low.includes("buy") || low.includes("outperform") || low.includes("overweight") || low.includes("accumulate") || low.includes("add")) {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:border-[#176B50] dark:bg-[#10251F] dark:text-[#20C997]";
  }
  if (low.includes("sell") || low.includes("reduce") || low.includes("underperform") || low.includes("underweight")) {
    return "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:border-[#713047] dark:bg-[#29151E] dark:text-[#F06575]";
  }
  return "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
}

interface StockReportCardProps {
  report: StockResearchReport;
  ltp: number | null;
  channel?: string;
  showTickers?: boolean;
  defaultExpanded?: boolean;
}

export function StockReportCard({
  report,
  ltp,
  channel = "EquityResearchReportsbyMWIZ",
  showTickers = true,
  defaultExpanded = false,
}: StockReportCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const upsidePct =
    typeof report.target_price === "number" && typeof ltp === "number" && ltp > 0
      ? ((report.target_price - ltp) / ltp) * 100
      : null;

  const actionPointers = splitToActionPointers(report.detailed_summary || report.summary, [
    report.key_points,
  ]);
  const actionKeySet = new Set(
    actionPointers.map((p) => p.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 60)),
  );
  const highlights = (report.financial_highlights ?? []).filter(
    (h) => !actionKeySet.has(h.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 60)),
  );

  return (
    <article className="saas-card space-y-2.5 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {showTickers
            ? report.tickers.map((t) => (
                <Link
                  key={t}
                  to={`/stock/${t}`}
                  className="rounded-md bg-[#1B1A45] px-2 py-0.5 font-semibold text-[#8585F5] hover:text-[#9292FF]"
                >
                  {t}
                </Link>
              ))
            : null}
          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase ${ratingBadgeClass(report.rating)}`}>
            {report.rating || "NOT RATED"}
          </span>
          {typeof report.target_price === "number" ? (
            <span className="font-semibold text-slate-800 dark:text-[#E8EDF5] num-tabular">
              TP {formatInr(report.target_price, "exact")}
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
          {report.valuation_basis ? (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-[#182238] dark:text-[#A0AEC0]">
              {report.valuation_basis}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-slate-500 dark:text-[#A0AEC0] num-tabular">
            Source: <strong className="font-medium text-slate-700 dark:text-[#E8EDF5]">{report.broker || "Sell-side Broker"}</strong> ·{" "}
            {report.report_date || formatIstTimestamp(report.published_at)}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="rounded-md border border-[#8585F5]/40 bg-[#8585F5]/10 px-2.5 py-1 text-[11px] font-medium text-[#6C6CE5] transition hover:bg-[#8585F5]/20 dark:text-[#A2A2FF]"
          >
            {expanded ? "Hide Detailed Summary" : "View Detailed Summary"}
          </button>
        </div>
      </div>

      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
        {report.title || report.filename}
      </h3>
      <p className="font-normal leading-relaxed text-slate-600 dark:text-[#A0AEC0]">
        {report.summary}
      </p>

      {expanded ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-[#263149] dark:bg-[#141D30]">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
              Key Pointers &amp; Action Points
            </div>
            <ul className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-[#CBD5E1]">
              {actionPointers.map((pt, idx) => (
                <li key={`${idx}-${pt}`} className="flex items-start gap-2">
                  <span className="mt-0.5 text-[#8585F5]">•</span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 dark:text-[#A0AEC0] num-tabular">
            {typeof report.cmp_in_report === "number" ? (
              <span>
                Report CMP: <strong className="text-slate-900 dark:text-[#E8EDF5]">{formatInr(report.cmp_in_report, "exact")}</strong>
              </span>
            ) : null}
            {report.valuation_basis ? (
              <span>
                Valuation Basis: <strong className="text-slate-900 dark:text-[#E8EDF5]">{report.valuation_basis}</strong>
              </span>
            ) : null}
            <span>
              Origin: <strong className="text-slate-900 dark:text-[#E8EDF5]">{report.broker}</strong> via Telegram @{channel} ({report.filename})
            </span>
          </div>

          {highlights.length > 0 ? (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
                Additional Financial Metrics
              </div>
              <ul className="mt-1 space-y-1 text-slate-700 dark:text-[#E8EDF5]">
                {highlights.map((h, i) => (
                  <li key={`${i}-${h}`}>• {h}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {(report.catalysts.length > 0 || report.risks.length > 0) ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {report.catalysts.length > 0 ? (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-slate-700 dark:border-[#176B50]/60 dark:bg-[#10251F]/60 dark:text-[#E8EDF5]">
                  <div className="font-semibold text-emerald-700 dark:text-[#20C997]">Catalysts</div>
                  <ul className="mt-1 space-y-0.5">
                    {report.catalysts.map((c, i) => (
                      <li key={`${i}-${c}`}>• {c}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {report.risks.length > 0 ? (
                <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-[11px] text-slate-700 dark:border-[#713047]/60 dark:bg-[#29151E]/60 dark:text-[#E8EDF5]">
                  <div className="font-semibold text-rose-700 dark:text-[#F06575]">Risks</div>
                  <ul className="mt-1 space-y-0.5">
                    {report.risks.map((rk, i) => (
                      <li key={`${i}-${rk}`}>• {rk}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : report.key_points.length > 0 ? (
        <ul className="space-y-1 text-slate-700 dark:text-[#E8EDF5]">
          {report.key_points.slice(0, 2).map((pt, i) => (
            <li key={`${i}-${pt}`}>• {pt}</li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

interface MacroReportCardProps {
  report: MacroResearchReport;
  channel?: string;
  defaultExpanded?: boolean;
}

export function MacroReportCard({
  report,
  channel = "EquityResearchReportsbyMWIZ",
  defaultExpanded = false,
}: MacroReportCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const actionPointers = splitToActionPointers(report.detailed_summary || report.summary, [
    report.key_takeaways,
  ]);

  return (
    <article className="saas-card space-y-2.5 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-md bg-[#1B1A45] px-2 py-0.5 text-[10px] font-semibold text-[#8585F5]">
          {report.scope}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-slate-500 dark:text-[#A0AEC0] num-tabular">
            Source: <strong className="font-medium text-slate-700 dark:text-[#E8EDF5]">{report.broker}</strong> · {report.report_date}
          </span>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="rounded-md border border-[#8585F5]/40 bg-[#8585F5]/10 px-2.5 py-1 text-[11px] font-medium text-[#6C6CE5] transition hover:bg-[#8585F5]/20 dark:text-[#A2A2FF]"
          >
            {expanded ? "Hide Detailed Summary" : "View Detailed Summary"}
          </button>
        </div>
      </div>

      <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
        {report.title || report.filename}
      </h3>
      <p className="font-normal leading-relaxed text-slate-600 dark:text-[#A0AEC0]">
        {report.summary}
      </p>

      {expanded ? (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-[#263149] dark:bg-[#141D30]">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
              Key Pointers &amp; Action Points
            </div>
            <ul className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-slate-700 dark:text-[#CBD5E1]">
              {actionPointers.map((pt, idx) => (
                <li key={`${idx}-${pt}`} className="flex items-start gap-2">
                  <span className="mt-0.5 text-[#8585F5]">•</span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
          {report.market_implication ? (
            <div className="rounded-lg border border-slate-200 bg-white/80 px-3 py-2 text-[11px] text-slate-700 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
              <strong className="font-medium text-slate-900 dark:text-[#E8EDF5]">Implication:</strong>{" "}
              {report.market_implication}
            </div>
          ) : null}
          <div className="text-[11px] text-slate-500 dark:text-[#A0AEC0]">
            Origin: <strong className="text-slate-700 dark:text-[#E8EDF5]">{report.broker}</strong> via Telegram @{channel} ({report.filename})
          </div>
        </div>
      ) : (
        <>
          {report.key_takeaways.length > 0 ? (
            <ul className="space-y-1 text-slate-700 dark:text-[#E8EDF5]">
              {report.key_takeaways.slice(0, 3).map((pt, i) => (
                <li key={`${i}-${pt}`}>• {pt}</li>
              ))}
            </ul>
          ) : null}
          {report.market_implication ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
              <strong className="font-medium text-slate-900 dark:text-[#E8EDF5]">Implication:</strong>{" "}
              {report.market_implication}
            </div>
          ) : null}
        </>
      )}

      {report.sectors.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {report.sectors.map((sec) => (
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
  );
}
