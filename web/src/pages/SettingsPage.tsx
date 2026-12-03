import { useEffect, useState } from "react";
import { fetchDataFile } from "../lib/dataClient";
import { formatIstTimestamp, isStale } from "../lib/format";
import { DEFAULT_CONVICTION_WEIGHTS } from "../lib/storage/research";
import {
  BROWSER_LLM_PRESETS,
  clearBrowserLlmConfig,
  loadBrowserLlmConfig,
  saveBrowserLlmConfig,
  type BrowserLlmConfig,
  type BrowserLlmProviderId,
} from "../lib/storage/browserLlm";
import type { FactorMapPayload, MetaPayload } from "../types/data";
import type { ConvictionWeights } from "../types/portfolio";

interface SettingsPageProps {
  convictionWeights: ConvictionWeights;
  onChangeConvictionWeights: (next: ConvictionWeights) => void;
  factorOverrides: Record<string, Record<string, number>>;
  onChangeFactorOverrides: (next: Record<string, Record<string, number>>) => void;
}

const MANUAL_FORECAST_TEMPLATE = [
  "fiscal_year,revenue,ebitda,pat,eps,target_price,as_of,note",
  "FY27E,125000.00,32000.00,21000.00,58.50,1650.00,2026-12-03T17:00:00+05:30,Values in INR Cr except EPS & target_price (INR/sh)",
  "FY28E,142500.00,37000.00,24500.00,68.20,1850.00,2026-12-03T17:00:00+05:30,Leave unknown cells blank",
  "FY29E,161000.00,42500.00,28200.00,78.50,2050.00,2026-12-03T17:00:00+05:30,Save as data/forecasts/manual/<TICKER>.csv",
].join("\n");

const WEIGHT_FIELDS: Array<{ key: keyof ConvictionWeights; label: string }> = [
  { key: "upsideToTarget", label: "Upside to Target" },
  { key: "forecastGrowth", label: "Forecast Growth (CAGR)" },
  { key: "valuationVsHistory", label: "Valuation vs 1Y History" },
  { key: "newsSentimentTrend", label: "News Sentiment Trend" },
  { key: "momentum6m", label: "6M Momentum" },
  { key: "liquidity", label: "Liquidity (20D Turnover)" },
];

function downloadTemplate() {
  const blob = new Blob([MANUAL_FORECAST_TEMPLATE], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "_TEMPLATE.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function SettingsPage({
  convictionWeights,
  onChangeConvictionWeights,
  factorOverrides,
  onChangeFactorOverrides,
}: SettingsPageProps) {
  const [meta, setMeta] = useState<MetaPayload | null>(null);
  const [factorMap, setFactorMap] = useState<FactorMapPayload | null>(null);
  const [selectedTicker, setSelectedTicker] = useState("BEL");
  const [browserLlm, setBrowserLlm] = useState<BrowserLlmConfig>(() => loadBrowserLlmConfig());
  const [keySavedMsg, setKeySavedMsg] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<MetaPayload>("meta.json"),
      fetchDataFile<FactorMapPayload>("factor_map.json"),
    ]).then(([mRes, fRes]) => {
      if (!active) return;
      if (mRes.data) setMeta(mRes.data);
      if (fRes.data) {
        setFactorMap(fRes.data);
        const first = Object.keys(fRes.data.tickers).sort()[0];
        if (first) setSelectedTicker(first);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const totalWeight = Object.values(convictionWeights).reduce((acc, v) => acc + v, 0);
  const baseFactors = factorMap?.tickers?.[selectedTicker] ?? {};
  const mergedFactors = { ...baseFactors, ...(factorOverrides[selectedTicker] ?? {}) };

  const handleFactorEdit = (factorKey: string, val: number) => {
    const clamped = Math.max(-2, Math.min(2, val));
    onChangeFactorOverrides({
      ...factorOverrides,
      [selectedTicker]: {
        ...(factorOverrides[selectedTicker] ?? {}),
        [factorKey]: clamped,
      },
    });
  };

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-200 pb-3 dark:border-zinc-800">
        <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
          Settings &amp; Diagnostics
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          Conviction score weights, factor map overrides (localStorage), Tier-1 manual forecast template, and dataset freshness.
        </p>
      </div>

      <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
              Conviction Score Weights (Normalized to 100%)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Current sum: <strong className="font-mono">{totalWeight}</strong> (auto-normalized during scoring).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeConvictionWeights(DEFAULT_CONVICTION_WEIGHTS)}
            className="rounded border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Reset Defaults
          </button>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {WEIGHT_FIELDS.map(({ key, label }) => (
            <label key={key} className="flex items-center justify-between gap-2 rounded border border-slate-200 p-2.5 text-xs dark:border-zinc-800">
              <span>{label}</span>
              <input
                type="number"
                min={0}
                max={100}
                value={convictionWeights[key]}
                onChange={(e) =>
                  onChangeConvictionWeights({
                    ...convictionWeights,
                    [key]: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-16 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-right font-mono dark:border-zinc-700 dark:bg-zinc-950"
              />
            </label>
          ))}
        </div>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
              Factor Sensitivity Map Overrides (localStorage)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Defaults loaded from <code>pipeline/config/factor_map.json</code>. Override signed betas per ticker locally.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {factorMap ? (
              <select
                aria-label="Select ticker factor map"
                value={selectedTicker}
                onChange={(e) => setSelectedTicker(e.target.value)}
                className="rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              >
                {Object.keys(factorMap.tickers)
                  .sort()
                  .map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
              </select>
            ) : null}
            <button
              type="button"
              onClick={() => onChangeFactorOverrides({})}
              className="rounded border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              Clear Overrides
            </button>
          </div>
        </div>

        {factorMap ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {factorMap.factors.map((f) => (
              <label key={f.key} className="flex items-center justify-between gap-2 rounded border border-slate-200 p-2 text-xs dark:border-zinc-800">
                <span className="truncate">{f.label}</span>
                <input
                  type="number"
                  step="0.05"
                  min={-2}
                  max={2}
                  value={mergedFactors[f.key] ?? 0}
                  onChange={(e) => handleFactorEdit(f.key, Number(e.target.value) || 0)}
                  className="w-16 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-right font-mono dark:border-zinc-700 dark:bg-zinc-950"
                />
              </label>
            ))}
          </div>
        ) : null}
      </section>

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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
              Optional Browser LLM API Key (localStorage Only)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Powers on-demand &ldquo;Ask about this stock&rdquo; Q&amp;A in Stock Detail. Never committed or sent to any backend.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                saveBrowserLlmConfig(browserLlm);
                setKeySavedMsg(true);
              }}
              className="rounded bg-sky-600 px-3 py-1 font-mono text-xs font-medium text-white hover:bg-sky-500"
            >
              {keySavedMsg ? "Saved ✓" : "Save Key"}
            </button>
            <button
              type="button"
              onClick={() => {
                clearBrowserLlmConfig();
                setBrowserLlm(loadBrowserLlmConfig());
                setKeySavedMsg(false);
              }}
              className="rounded border border-slate-300 px-2.5 py-1 font-mono text-xs text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs">
          <label className="space-y-1">
            <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">Provider</span>
            <select
              value={browserLlm.provider}
              onChange={(e) => {
                const p = e.target.value as BrowserLlmProviderId;
                setBrowserLlm({
                  ...browserLlm,
                  provider: p,
                  model: BROWSER_LLM_PRESETS[p].defaultModel,
                });
                setKeySavedMsg(false);
              }}
              className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
            >
              {Object.entries(BROWSER_LLM_PRESETS).map(([id, info]) => (
                <option key={id} value={id}>
                  {info.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">Model</span>
            <input
              type="text"
              value={browserLlm.model}
              onChange={(e) => {
                setBrowserLlm({ ...browserLlm, model: e.target.value });
                setKeySavedMsg(false);
              }}
              className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
            />
          </label>
          <label className="space-y-1">
            <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">API Key</span>
            <input
              type="password"
              value={browserLlm.apiKey}
              onChange={(e) => {
                setBrowserLlm({ ...browserLlm, apiKey: e.target.value });
                setKeySavedMsg(false);
              }}
              placeholder="Paste key (stays in browser)"
              className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono dark:border-zinc-700 dark:bg-zinc-950"
            />
          </label>
        </div>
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
    </div>
  );
}
