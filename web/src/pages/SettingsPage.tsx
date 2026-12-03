import { useEffect, useState } from "react";
import { fetchDataFile } from "../lib/dataClient";
import { formatIstTimestamp, isStale } from "../lib/format";
import type { MetaPayload } from "../types/data";

const MANUAL_FORECAST_TEMPLATE = [
  "fiscal_year,revenue,ebitda,pat,eps,target_price,as_of,note",
  "FY27E,125000.00,32000.00,21000.00,58.50,1650.00,2026-12-03T17:00:00+05:30,Values in INR Cr except EPS & target_price (INR/sh)",
  "FY28E,142500.00,37000.00,24500.00,68.20,1850.00,2026-12-03T17:00:00+05:30,Leave unknown cells blank",
  "FY29E,161000.00,42500.00,28200.00,78.50,2050.00,2026-12-03T17:00:00+05:30,Save as data/forecasts/manual/<TICKER>.csv",
].join("\n");

function downloadTemplate() {
  const blob = new Blob([MANUAL_FORECAST_TEMPLATE], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "_TEMPLATE.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function SettingsPage() {
  const [meta, setMeta] = useState<MetaPayload | null>(null);

  useEffect(() => {
    let active = true;
    void fetchDataFile<MetaPayload>("meta.json").then((res) => {
      if (active && res.data) setMeta(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-200 pb-3 dark:border-zinc-800">
        <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
          Settings &amp; Diagnostics
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          Dataset freshness diagnostics, Tier-1 manual forecast template, and upcoming Phase 5–6 weights/API key controls.
        </p>
      </div>

      <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
              Tier 1 Manual Forecast CSV Template
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              Place model files at <code>data/forecasts/manual/&lt;TICKER&gt;.csv</code> to override consensus (T2) and sector mean-reversion (T3).
            </p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            className="rounded bg-sky-600 px-3 py-1.5 font-mono text-xs font-medium text-white hover:bg-sky-500"
          >
            Download _TEMPLATE.csv
          </button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
          {MANUAL_FORECAST_TEMPLATE}
        </pre>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
          Dataset Freshness (meta.json)
        </h2>
        {!meta ? (
          <div className="mt-2 text-xs text-slate-500 dark:text-zinc-400">Loading meta.json...</div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="py-1.5 pr-3">Dataset</th>
                  <th className="py-1.5 pr-3">Source</th>
                  <th className="py-1.5 pr-3">as_of (IST)</th>
                  <th className="py-1.5 pr-3 text-right">Count</th>
                  <th className="py-1.5 pr-3">Status</th>
                  <th className="py-1.5">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                {Object.entries(meta.datasets).map(([name, info]) => {
                  const stale = isStale(info.as_of, info.freshness);
                  return (
                    <tr key={name}>
                      <td className="py-2 pr-3 font-semibold">{name}</td>
                      <td className="py-2 pr-3 text-slate-500 dark:text-zinc-400">{info.source}</td>
                      <td className="py-2 pr-3 num-tabular">{formatIstTimestamp(info.as_of)}</td>
                      <td className="py-2 pr-3 text-right num-tabular">{info.count}</td>
                      <td className="py-2 pr-3">
                        {stale ? (
                          <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                            stale
                          </span>
                        ) : (
                          <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] dark:border-zinc-700">
                            fresh
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-slate-500 dark:text-zinc-400">{info.reason ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
        <span className="font-mono uppercase tracking-wider">Upcoming Controls:</span>{" "}
        Conviction score weights, factor map overrides (Phase 5), and optional browser-only LLM API key (Phase 6) will appear here.
      </section>
    </div>
  );
}
