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
      <div className="border-b border-slate-200 pb-3.5 dark:border-[#202B40]">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings &amp; Diagnostics
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
          Conviction score weights, factor map overrides (localStorage), Tier-1 manual forecast template, and dataset freshness.
        </p>
      </div>

      <section className="saas-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Conviction Score Weights (Normalized to 100%)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              Current sum: <strong className="font-mono text-slate-900 dark:text-white">{totalWeight}</strong> (auto-normalized during scoring).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeConvictionWeights(DEFAULT_CONVICTION_WEIGHTS)}
            className="saas-btn-secondary"
          >
            Reset Defaults
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {WEIGHT_FIELDS.map(({ key, label }) => (
            <label key={key} className="saas-card-subtle flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">{label}</span>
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
                className="saas-input w-16 py-1 text-right font-mono text-xs"
              />
            </label>
          ))}
        </div>
      </section>

      <section className="saas-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Factor Sensitivity Map Overrides (localStorage)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              Defaults loaded from <code>pipeline/config/factor_map.json</code>. Override signed betas per ticker locally.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {factorMap ? (
              <select
                aria-label="Select ticker factor map"
                value={selectedTicker}
                onChange={(e) => setSelectedTicker(e.target.value)}
                className="saas-input py-1 font-mono text-xs"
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
              className="saas-btn-secondary"
            >
              Clear Overrides
            </button>
          </div>
        </div>

        {factorMap ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {factorMap.factors.map((f) => (
              <label key={f.key} className="saas-card-subtle flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="truncate font-medium text-slate-700 dark:text-slate-200">{f.label}</span>
                <input
                  type="number"
                  step="0.05"
                  min={-2}
                  max={2}
                  value={mergedFactors[f.key] ?? 0}
                  onChange={(e) => handleFactorEdit(f.key, Number(e.target.value) || 0)}
                  className="saas-input w-16 px-1.5 py-1 text-right font-mono text-xs"
                />
              </label>
            ))}
          </div>
        ) : null}
      </section>

      <section className="saas-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Tier 1 Manual Forecast CSV Template
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              Place model files at <code>data/forecasts/manual/&lt;TICKER&gt;.csv</code> to override consensus (T2) and sector mean-reversion (T3).
            </p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            className="saas-btn-primary"
          >
            Download _TEMPLATE.csv
          </button>
        </div>
        <pre className="saas-card-subtle mt-3.5 overflow-x-auto p-3.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
          {MANUAL_FORECAST_TEMPLATE}
        </pre>
      </section>

      <section className="saas-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Optional Browser LLM API Key (localStorage Only)
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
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
              className="saas-btn-primary"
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
              className="saas-btn-secondary"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
          <label className="space-y-1.5">
            <span className="font-medium text-slate-600 dark:text-[#94A3B8]">Provider</span>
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
              className="saas-input w-full font-mono text-xs"
            >
              {Object.entries(BROWSER_LLM_PRESETS).map(([id, info]) => (
                <option key={id} value={id}>
                  {info.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="font-medium text-slate-600 dark:text-[#94A3B8]">Model</span>
            <input
              type="text"
              value={browserLlm.model}
              onChange={(e) => {
                setBrowserLlm({ ...browserLlm, model: e.target.value });
                setKeySavedMsg(false);
              }}
              className="saas-input w-full font-mono text-xs"
            />
          </label>
          <label className="space-y-1.5">
            <span className="font-medium text-slate-600 dark:text-[#94A3B8]">API Key</span>
            <input
              type="password"
              value={browserLlm.apiKey}
              onChange={(e) => {
                setBrowserLlm({ ...browserLlm, apiKey: e.target.value });
                setKeySavedMsg(false);
              }}
              placeholder={
                BROWSER_LLM_PRESETS[browserLlm.provider].requiresKey
                  ? "Paste key (stays in browser)"
                  : "Optional for Local Ollama"
              }
              className="saas-input w-full font-mono text-xs"
            />
          </label>
        </div>
        <p className="mt-2.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
          {BROWSER_LLM_PRESETS[browserLlm.provider].note}
        </p>
      </section>

      <section className="saas-card p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Dataset Freshness (meta.json)
        </h2>
        {!meta ? (
          <div className="mt-2.5 text-xs text-slate-500 dark:text-[#94A3B8]">Loading meta.json...</div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-[#94A3B8]">
                  <th className="py-2 pl-3 pr-3">Dataset</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">as_of (IST)</th>
                  <th className="py-2 pr-3 text-right">Count</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#202B40]">
                {Object.entries(meta.datasets).map(([name, info]) => {
                  const stale = isStale(info.as_of, info.freshness);
                  return (
                    <tr key={name} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#141E36]">
                      <td className="py-2.5 pl-3 pr-3 font-semibold text-slate-900 dark:text-white">{name}</td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-[#94A3B8]">{info.source}</td>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200 num-tabular">{formatIstTimestamp(info.as_of)}</td>
                      <td className="py-2.5 pr-3 text-right text-slate-700 dark:text-slate-200 num-tabular">{info.count}</td>
                      <td className="py-2.5 pr-3">
                        {stale ? (
                          <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                            stale
                          </span>
                        ) : (
                          <span className="rounded-md bg-[#7778F5]/15 px-1.5 py-0.5 text-[10px] font-medium uppercase text-[#5D5EE5] ring-1 ring-[#7778F5]/30 dark:text-[#A5A6FA]">
                            fresh
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500 dark:text-[#94A3B8]">{info.reason ?? "—"}</td>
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
