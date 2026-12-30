import { useState } from "react";
import {
  MORNING_FACTOR_LABELS,
  scoreMorningRegime,
} from "../lib/analytics/morningBriefRegime";
import { formatIstTimestamp, isStale } from "../lib/format";
import type {
  MorningBriefMarketRow,
  MorningBriefPayload,
  MorningBriefRegimeTag,
} from "../types/data";

interface DailyBriefCardProps {
  brief: MorningBriefPayload | null;
  archiveDates?: string[];
  selectedDate?: string;
  onSelectDate?: (date: string) => void;
  loading: boolean;
  error: string | null;
  showTitle?: boolean;
}

function regimeBadgeClasses(tag: MorningBriefRegimeTag): string {
  switch (tag) {
    case "Risk-On":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:border-[#176B50] dark:bg-[#10251F] dark:text-[#20C997]";
    case "Risk-Off":
      return "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:border-[#713047] dark:bg-[#29151E] dark:text-[#F06575]";
    default:
      return "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300";
  }
}

function impactBadgeClasses(impact: "positive" | "negative" | "neutral"): string {
  switch (impact) {
    case "positive":
      return "bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:bg-[#10251F] dark:text-[#20C997] dark:ring-[#176B50]";
    case "negative":
      return "bg-rose-500/15 text-rose-700 ring-1 ring-rose-500/30 dark:bg-[#29151E] dark:text-[#F06575] dark:ring-[#713047]";
    default:
      return "bg-[#1B1A45]/10 text-[#5D5EE5] ring-1 ring-[#8585F5]/30 dark:bg-[#1B1A45] dark:text-[#8585F5]";
  }
}

function deltaTone(val: number | null): string {
  if (val === null || Number.isNaN(val) || val === 0) return "text-slate-500 dark:text-[#A0AEC0]";
  return val > 0 ? "text-emerald-600 dark:text-[#20C997]" : "text-rose-600 dark:text-[#F06575]";
}

function formatMarketChange(val: number | null, unit: "%" | "bps"): string {
  if (val === null || Number.isNaN(val)) return "n/a";
  const sign = val > 0 ? "+" : "";
  if (unit === "bps") return `${sign}${val.toFixed(1)} bps`;
  return `${sign}${val.toFixed(2)}%`;
}

function renderSignalBadge(signal: MorningBriefMarketRow["signal"]) {
  switch (signal) {
    case "up":
      return <span className="font-semibold text-emerald-600 dark:text-[#20C997]">▲ UP</span>;
    case "down":
      return <span className="font-semibold text-rose-600 dark:text-[#F06575]">▼ DOWN</span>;
    case "flat":
      return <span className="font-medium text-slate-500 dark:text-[#A0AEC0]">▬ FLAT</span>;
    default:
      return <span className="text-slate-400 dark:text-[#A0AEC0]">n/a</span>;
  }
}

function formatSectorTag(sector: string | null | undefined): string {
  const raw = (sector ?? "macro").trim();
  if (raw.toLowerCase() === "it") return "IT";
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatSignedCr(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined) return "n/a";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}₹${Math.abs(value).toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} Cr`;
}

function AiDraftedTag() {
  return (
    <span className="shrink-0 whitespace-nowrap rounded-md border border-[#8585F5]/30 bg-[#1B1A45]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#5D5EE5] dark:bg-[#1B1A45] dark:text-[#8585F5]">
      AI-drafted, verify before use
    </span>
  );
}

export function DailyBriefCard({
  brief,
  archiveDates = [],
  selectedDate = "latest",
  onSelectDate,
  loading,
  error,
  showTitle = true,
}: DailyBriefCardProps) {
  const [headlinesOpen, setHeadlinesOpen] = useState(false);

  if (loading) {
    return (
      <section className="saas-card p-5 text-xs text-slate-500 dark:text-[#A0AEC0]">
        Loading Morning Analyst Brief...
      </section>
    );
  }

  if (error || !brief || !brief.meta || !brief.regime || !brief.sentiment) {
    return (
      <section className="rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-xs font-medium text-red-600 dark:text-[#F06575]">
        Morning Analyst Brief unavailable: {error ?? "latest.json not found"}
      </section>
    );
  }

  const stale = isStale(brief.meta.generated_at, "fresh");
  const jsRegime = scoreMorningRegime(brief.score_inputs);
  const sentiment = brief.sentiment;
  const narrativeReady = brief.meta.narrative_status !== "unavailable";
  const sentimentPctWidth =
    sentiment.score !== null ? Math.min(100, Math.max(0, ((sentiment.score + 1) / 2) * 100)) : 50;

  return (
    <section
      aria-label="Morning Analyst Brief"
      className="saas-card space-y-5 p-5 print-brief-grid"
    >
      {/* 1. Header: date, timestamp, data cutoff, regime badge, archive dropdown & print */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263149]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            {showTitle ? (
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
                Morning Analyst Brief
              </h2>
            ) : null}
            <span
              className={`rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${regimeBadgeClasses(brief.regime.tag)}`}
            >
              {brief.regime.tag} ({brief.regime.total >= 0 ? `+${brief.regime.total}` : brief.regime.total})
            </span>
            {brief.regime.changed && brief.regime.prev_tag ? (
              <span className="rounded-md bg-[#1B1A45] px-2 py-0.5 text-[10px] font-medium text-[#8585F5] ring-1 ring-[#8585F5]/30">
                Shifted from {brief.regime.prev_tag}
              </span>
            ) : brief.regime.prev_tag ? (
              <span className="text-[11px] text-slate-500 dark:text-[#A0AEC0]">
                Prior: {brief.regime.prev_tag} (unchanged)
              </span>
            ) : null}
            {stale ? (
              <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                STALE
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0] num-tabular">
            <span>Brief Date: <strong className="font-semibold text-slate-800 dark:text-[#E8EDF5]">{brief.meta.date}</strong></span>
            <span>Generated: {formatIstTimestamp(brief.meta.generated_at)}</span>
            <span>Cutoff: {brief.meta.data_cutoff}</span>
            {brief.meta.model ? <span>Model: {brief.meta.model}</span> : null}
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {archiveDates.length > 0 && onSelectDate ? (
            <label className="flex items-center gap-1.5 text-xs">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#A0AEC0]">Archive:</span>
              <select
                aria-label="Select brief date"
                value={selectedDate}
                onChange={(e) => onSelectDate(e.target.value)}
                className="saas-input py-1 text-xs font-medium"
              >
                <option value="latest">Latest ({archiveDates[0]})</option>
                {archiveDates.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button
            type="button"
            onClick={() => window.print()}
            className="saas-btn-secondary py-1 text-xs"
          >
            Print / PDF
          </button>
        </div>
      </div>

      {!narrativeReady ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          Narrative status: <strong>unavailable</strong>
          {brief.meta.narrative_note ? ` — ${brief.meta.narrative_note}` : " (displaying deterministic quantitative brief only)."}
        </div>
      ) : null}

      {/* 2. Bottom Line */}
      <div className="saas-card-subtle space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
            Bottom Line
          </h3>
          {narrativeReady ? <AiDraftedTag /> : null}
        </div>
        <ul className="space-y-1.5 text-xs font-normal leading-relaxed text-slate-700 dark:text-[#E8EDF5]">
          {brief.bottom_line.length === 0 ? (
            <li className="text-slate-500 dark:text-[#A0AEC0]">n/a</li>
          ) : (
            brief.bottom_line.slice(0, 3).map((line, i) => (
              <li key={`${i}-${line.slice(0, 16)}`} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8585F5]" />
                <span>{line}</span>
              </li>
            ))
          )}
        </ul>
      </div>

      {/* 3. Dashboard Market Table */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
            Cross-Asset Market Monitor
          </h3>
          <span className="text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0] num-tabular">
            Nifty 50DMA: {brief.score_inputs.nifty_50dma !== null && brief.score_inputs.nifty_50dma !== undefined ? brief.score_inputs.nifty_50dma.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "n/a"} · 200DMA:{" "}
            {brief.score_inputs.nifty_200dma !== null && brief.score_inputs.nifty_200dma !== undefined ? brief.score_inputs.nifty_200dma.toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "n/a"}
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#263149]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                <th className="px-4 py-2.5">Asset</th>
                <th className="px-3 py-2.5 text-right">Level</th>
                <th className="px-3 py-2.5 text-right">1D</th>
                <th className="px-3 py-2.5 text-right">1W</th>
                <th className="px-3 py-2.5 text-right">1M</th>
                <th className="px-3 py-2.5 text-right">z-score (1Y)</th>
                <th className="px-4 py-2.5 text-right">Signal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
              {brief.markets.map((m) => {
                const highZ = m.z_1m !== null && Math.abs(m.z_1m) > 1.5;
                return (
                  <tr key={m.id} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#182238]/60">
                    <td className="px-4 py-2 font-medium text-slate-900 dark:text-[#E8EDF5]">
                      <div>{m.label}</div>
                      <div className="text-[10px] font-normal text-slate-400 dark:text-[#A0AEC0]">{m.group}</div>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                      {m.level !== null
                        ? `${m.level.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${m.unit === "bps" ? "%" : ""}`
                        : "n/a"}
                    </td>
                    <td className={`px-3 py-2 text-right font-semibold num-tabular ${deltaTone(m.chg_1d)}`}>
                      {formatMarketChange(m.chg_1d, m.unit)}
                    </td>
                    <td className={`px-3 py-2 text-right font-semibold num-tabular ${deltaTone(m.chg_1w)}`}>
                      {formatMarketChange(m.chg_1w, m.unit)}
                    </td>
                    <td className={`px-3 py-2 text-right font-semibold num-tabular ${deltaTone(m.chg_1m)}`}>
                      {formatMarketChange(m.chg_1m, m.unit)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold num-tabular">
                      {m.z_1m !== null ? (
                        <span
                          className={
                            highZ
                              ? "rounded-md bg-amber-500/20 px-1.5 py-0.5 text-amber-800 ring-1 ring-amber-500/40 dark:text-amber-300"
                              : deltaTone(m.z_1m)
                          }
                        >
                          {m.z_1m > 0 ? `+${m.z_1m.toFixed(2)}σ` : `${m.z_1m.toFixed(2)}σ`}
                        </span>
                      ) : (
                        <span className="font-normal text-slate-400 dark:text-[#A0AEC0]">n/a</span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right text-[11px]">
                      {renderSignalBadge(m.signal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Regime Scorecard + 7. Headline Sentiment Gauge (kept strictly separate) */}
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="saas-card-subtle space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Regime Scorecard
            </h3>
            <span className="text-xs font-semibold text-[#8585F5] num-tabular">
              Total: {jsRegime.total >= 0 ? `+${jsRegime.total}` : jsRegime.total} · {jsRegime.tag}
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {MORNING_FACTOR_LABELS.map((factor) => {
              const inputLabel = String(
                (brief.score_inputs as Record<string, unknown>)[factor.key] ?? "unknown",
              );
              const pts = jsRegime.scores[factor.key] ?? 0;
              const fiiDetail =
                factor.key === "fii" && brief.score_inputs.fii_net_cr != null
                  ? ` · FII ${formatSignedCr(brief.score_inputs.fii_net_cr, 0)}`
                  : "";
              return (
                <div
                  key={factor.key}
                  title={factor.ruleHint}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-[#263149] dark:bg-[#131E32]"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-[#E8EDF5]">{factor.label}</div>
                    <div className="truncate text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0]">
                      {inputLabel}{fiiDetail}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 font-semibold num-tabular ${
                      pts > 0
                        ? "bg-emerald-500/15 text-emerald-700 dark:bg-[#10251F] dark:text-[#20C997]"
                        : pts < 0
                          ? "bg-rose-500/15 text-rose-700 dark:bg-[#29151E] dark:text-[#F06575]"
                          : "bg-slate-100 text-slate-500 dark:bg-[#182238] dark:text-[#A0AEC0]"
                    }`}
                  >
                    {pts > 0 ? `+${pts}` : pts}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-[#263149] dark:bg-[#131E32]">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                FII Net Cash
              </div>
              <div className={`font-semibold num-tabular ${deltaTone(brief.score_inputs.fii_net_cr ?? null)}`}>
                {formatSignedCr(brief.score_inputs.fii_net_cr)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-[#263149] dark:bg-[#131E32]">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                DII Net Cash
              </div>
              <div className={`font-semibold num-tabular ${deltaTone(brief.score_inputs.dii_net_cr ?? null)}`}>
                {formatSignedCr(brief.score_inputs.dii_net_cr)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-[#263149] dark:bg-[#131E32]">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                Nifty 50 Breadth
              </div>
              <div className="font-semibold text-slate-800 dark:text-[#E8EDF5] num-tabular">
                {brief.score_inputs.advance_decline != null &&
                brief.score_inputs.advances != null &&
                brief.score_inputs.declines != null
                  ? `${brief.score_inputs.advances}A / ${brief.score_inputs.declines}D (${brief.score_inputs.advance_decline.toFixed(2)}x)`
                  : brief.score_inputs.advance_decline != null
                    ? `${brief.score_inputs.advance_decline.toFixed(2)}x`
                    : "n/a"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-[#263149] dark:bg-[#131E32]">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-[#A0AEC0]">
                India 10Y G-Sec
              </div>
              <div className="font-semibold text-slate-800 dark:text-[#E8EDF5] num-tabular">
                {brief.score_inputs.india_10y != null
                  ? `${brief.score_inputs.india_10y.toFixed(2)}%`
                  : "n/a"}
              </div>
            </div>
          </div>
          <p className="text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0]">
            Rules: ≥ +4 Risk-On · ≤ -3 Risk-Off · otherwise Neutral/Transition. Sentiment is excluded from Regime Total.
          </p>
        </div>

        {/* 7. Sentiment Gauge + Expandable Headlines */}
        <div className="saas-card-subtle flex flex-col justify-between space-y-3 p-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  Headline Equity Sentiment
                </h3>
                <p className="text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0]">
                  Separate gauge ({sentiment.n_headlines} headlines · not in Regime Total)
                </p>
              </div>
              <div className={`text-lg font-semibold num-tabular ${deltaTone(sentiment.score)}`}>
                {sentiment.score !== null ? `${sentiment.score > 0 ? "+" : ""}${sentiment.score.toFixed(2)}` : "n/a"}
              </div>
            </div>

            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#131E32]">
                <div
                  className="h-full rounded-full bg-[#8585F5] transition-all duration-200"
                  style={{ width: `${sentimentPctWidth}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-slate-400 dark:text-[#A0AEC0] num-tabular">
                <span>-1.00 Bearish</span>
                <span>0.00</span>
                <span>+1.00 Bullish</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {(["it", "chemicals", "healthcare", "energy"] as const).map((sec) => {
                const sc = sentiment.by_sector[sec];
                return (
                  <div
                    key={sec}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-[#263149] dark:bg-[#131E32]"
                  >
                    <span className="font-medium text-slate-700 dark:text-[#E8EDF5]">
                      {formatSectorTag(sec)}
                    </span>
                    <span className={`font-semibold num-tabular ${deltaTone(sc)}`}>
                      {sc !== null ? `${sc > 0 ? "+" : ""}${sc.toFixed(2)}` : "n/a"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setHeadlinesOpen((v) => !v)}
            aria-expanded={headlinesOpen}
            className="no-print saas-btn-secondary w-full justify-between text-xs"
          >
            <span>{headlinesOpen ? "Hide Underlying Headlines" : `Show Underlying Headlines (${sentiment.items.length})`}</span>
            <span>{headlinesOpen ? "▲" : "▼"}</span>
          </button>
        </div>
      </div>

      {headlinesOpen && sentiment.items.length > 0 ? (
        <div className="no-print overflow-x-auto rounded-xl border border-slate-200 dark:border-[#263149]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                <th className="px-4 py-2">Headline</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Sector</th>
                <th className="px-4 py-2 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
              {sentiment.items.map((item, idx) => (
                <tr key={item.id ?? `${idx}-${item.title.slice(0, 12)}`}>
                  <td className="px-4 py-2 font-normal text-slate-800 dark:text-[#E8EDF5]">
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-[#8585F5] hover:underline"
                      >
                        {item.title}
                      </a>
                    ) : (
                      item.title
                    )}
                  </td>
                  <td className="px-3 py-2 text-slate-500 dark:text-[#A0AEC0]">{item.source}</td>
                  <td className="px-3 py-2 text-slate-500 dark:text-[#A0AEC0]">
                    {formatSectorTag(item.sector)}
                  </td>
                  <td className={`px-4 py-2 text-right font-semibold num-tabular ${deltaTone(item.score)}`}>
                    {item.score !== null ? `${item.score > 0 ? "+" : ""}${item.score.toFixed(2)}` : "n/a"} ({item.label})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {/* 5. Divergences */}
      {brief.divergences.length > 0 ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Cross-Asset Divergences
            </h3>
            <AiDraftedTag />
          </div>
          <div className={`grid gap-3 ${brief.divergences.length === 1 ? "grid-cols-1" : "md:grid-cols-2"}`}>
            {brief.divergences.map((div, idx) => (
              <div key={`${idx}-${div.title}`} className="saas-card-subtle p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-[#E8EDF5]">{div.title}</span>
                  {div.generated_by === "llm" ? (
                    <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-[#8585F5]">
                      AI-drafted
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 font-normal leading-relaxed text-slate-600 dark:text-[#A0AEC0]">
                  {div.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 6. Sector Transmission Cards */}
      {brief.sectors.length > 0 ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Sector Transmission (IT · Chemicals · Healthcare · Energy)
            </h3>
            <AiDraftedTag />
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {brief.sectors.map((sec) => (
              <div key={sec.sector} className="saas-card-subtle space-y-2 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-[#E8EDF5]">{sec.sector}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-medium uppercase ${impactBadgeClasses(sec.impact)}`}
                  >
                    {sec.impact}
                  </span>
                </div>
                <div className="font-normal text-slate-600 dark:text-[#A0AEC0]">
                  <strong className="font-medium text-slate-800 dark:text-[#E8EDF5]">Driver:</strong> {sec.driver}
                </div>
                <div className="font-normal text-slate-600 dark:text-[#A0AEC0]">
                  <strong className="font-medium text-slate-800 dark:text-[#E8EDF5]">Implication:</strong> {sec.implication}
                </div>
                <div className="border-t border-slate-200 pt-1.5 text-[11px] font-normal text-[#8585F5] dark:border-[#263149]">
                  <strong>Invalidation:</strong> {sec.watch}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* 8. Calendar + 9. Risks & Invalidation */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="saas-card-subtle space-y-2.5 p-4 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
            Macro &amp; Policy Calendar
          </h3>
          {brief.calendar.length === 0 ? (
            <div className="text-slate-500 dark:text-[#A0AEC0]">No upcoming events in data/calendar.json.</div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:text-[#A0AEC0]">
                  <th className="py-1.5 pr-2">Time</th>
                  <th className="py-1.5 pr-2">Event</th>
                  <th className="py-1.5 pr-2 text-right">Cons.</th>
                  <th className="py-1.5 text-right">Prior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                {brief.calendar.map((cal, idx) => (
                  <tr key={`${idx}-${cal.event}`}>
                    <td className="py-1.5 pr-2 font-medium text-slate-700 dark:text-[#E8EDF5] num-tabular">{[cal.date, cal.time].filter(Boolean).join(" · ")}</td>
                    <td className="py-1.5 pr-2 font-normal text-slate-700 dark:text-[#E8EDF5]">{cal.event}</td>
                    <td className="py-1.5 pr-2 text-right font-semibold text-slate-600 dark:text-[#A0AEC0] num-tabular">
                      {cal.consensus ?? "n/a"}
                    </td>
                    <td className="py-1.5 text-right font-semibold text-slate-600 dark:text-[#A0AEC0] num-tabular">
                      {cal.prior ?? "n/a"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="saas-card-subtle space-y-2.5 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Risks &amp; Invalidation Triggers
            </h3>
            {brief.risks.some((r) => r.generated_by === "llm") ? <AiDraftedTag /> : null}
          </div>
          {brief.risks.length === 0 ? (
            <div className="text-slate-500 dark:text-[#A0AEC0]">n/a</div>
          ) : (
            <ul className="space-y-2">
              {brief.risks.map((r, idx) => (
                <li
                  key={`${idx}-${r.risk.slice(0, 16)}`}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#263149] dark:bg-[#131E32]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-[#E8EDF5]">{r.risk}</span>
                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium uppercase text-rose-700 dark:bg-[#29151E] dark:text-[#F06575]">
                      {r.level}
                    </span>
                  </div>
                  <div className="mt-1 font-normal text-slate-600 dark:text-[#A0AEC0]">
                    <strong className="font-medium text-slate-800 dark:text-[#E8EDF5]">Action:</strong> {r.action}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* 10. Data Gaps */}
      <div className="border-t border-slate-200 pt-3.5 text-xs dark:border-[#263149]">
        <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
          Data Gaps &amp; Transparency ({brief.data_gaps.length})
        </div>
        {brief.data_gaps.length === 0 ? (
          <div className="mt-1 font-normal text-slate-500 dark:text-[#A0AEC0]">No data gaps reported.</div>
        ) : (
          <ul className="mt-1.5 grid gap-1 font-normal text-slate-500 dark:text-[#A0AEC0] sm:grid-cols-2">
            {brief.data_gaps.map((gap) => (
              <li key={gap}>• {gap}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
