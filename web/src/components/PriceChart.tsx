import { AreaSeries, ColorType, createChart } from "lightweight-charts";
import { useEffect, useRef } from "react";
import type { DailyClosePoint } from "../types/data";
import type { ThemeMode } from "../types/portfolio";

interface PriceChartProps {
  ticker: string;
  history: DailyClosePoint[];
  theme: ThemeMode;
}

export function PriceChart({ ticker, history, theme }: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || history.length < 2) return;

    // Guard for headless test environments (jsdom) without ResizeObserver or 2D canvas
    if (typeof ResizeObserver === "undefined") return;
    const probeCanvas = document.createElement("canvas");
    if (!probeCanvas.getContext || !probeCanvas.getContext("2d")) return;

    const isDark = theme === "dark";
    const chart = createChart(el, {
      width: el.clientWidth || 640,
      height: 250,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#09090b" : "#ffffff" },
        textColor: isDark ? "#a1a1aa" : "#475569",
      },
      grid: {
        vertLines: { color: isDark ? "#27272a" : "#e2e8f0" },
        horzLines: { color: isDark ? "#27272a" : "#e2e8f0" },
      },
      rightPriceScale: {
        borderColor: isDark ? "#27272a" : "#cbd5e1",
      },
      timeScale: {
        borderColor: isDark ? "#27272a" : "#cbd5e1",
      },
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: "#0ea5e9",
      topColor: "rgba(14, 165, 233, 0.28)",
      bottomColor: "rgba(14, 165, 233, 0.02)",
      lineWidth: 2,
    });

    const sorted = [...history]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((pt) => ({ time: pt.date, value: pt.close }));
    series.setData(sorted);
    chart.timeScale().fitContent();

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && width > 0) {
        chart.applyOptions({ width });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
    };
  }, [history, theme]);

  if (history.length < 2) {
    return (
      <div className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
        1Y Price Chart ({ticker}): n/a (insufficient daily close history)
      </div>
    );
  }

  return (
    <section className="rounded border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          {ticker} · 1Y Daily Close (TradingView Lightweight Charts)
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 num-tabular">
          {history.length} sessions
        </span>
      </div>
      <div ref={containerRef} className="h-[250px] w-full" />
    </section>
  );
}
