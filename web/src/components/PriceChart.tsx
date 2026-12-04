import { AreaSeries, ColorType, createChart } from "lightweight-charts";
import { useEffect, useRef } from "react";
import { canRenderCanvas } from "../lib/format";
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
    if (!el || history.length < 2 || !canRenderCanvas()) return;

    const isDark = theme === "dark";
    const chart = createChart(el, {
      width: el.clientWidth || 640,
      height: 250,
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#10182B" : "#ffffff" },
        textColor: isDark ? "#94A3B8" : "#475569",
      },
      grid: {
        vertLines: { color: isDark ? "#1B253B" : "#e2e8f0" },
        horzLines: { color: isDark ? "#1B253B" : "#e2e8f0" },
      },
      rightPriceScale: {
        borderColor: isDark ? "#202B40" : "#cbd5e1",
      },
      timeScale: {
        borderColor: isDark ? "#202B40" : "#cbd5e1",
      },
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: "#7778F5",
      topColor: isDark ? "rgba(119, 120, 245, 0.25)" : "rgba(119, 120, 245, 0.20)",
      bottomColor: isDark ? "rgba(119, 120, 245, 0.01)" : "rgba(119, 120, 245, 0.01)",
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
      <div className="saas-card p-5 text-xs text-slate-500 dark:text-[#94A3B8]">
        1Y Price Chart ({ticker}): n/a (insufficient daily close history)
      </div>
    );
  }

  return (
    <section className="saas-card p-5">
      <div className="mb-3 flex items-center justify-between text-xs">
        <span className="saas-eyebrow">
          {ticker} · 1Y Daily Close (TradingView Lightweight Charts)
        </span>
        <span className="font-mono text-[11px] text-slate-500 dark:text-[#94A3B8] num-tabular">
          {history.length} sessions
        </span>
      </div>
      <div ref={containerRef} className="h-[250px] w-full" />
    </section>
  );
}
