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
        background: { type: ColorType.Solid, color: isDark ? "#16161b" : "#ffffff" },
        textColor: isDark ? "#a2a2b2" : "#111111",
      },
      grid: {
        vertLines: { color: isDark ? "#262632" : "#e6e4dc" },
        horzLines: { color: isDark ? "#262632" : "#e6e4dc" },
      },
      rightPriceScale: {
        borderColor: isDark ? "#393947" : "#111111",
      },
      timeScale: {
        borderColor: isDark ? "#393947" : "#111111",
      },
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: isDark ? "#5989ff" : "#2962ff",
      topColor: isDark ? "rgba(89, 137, 255, 0.30)" : "rgba(41, 98, 255, 0.22)",
      bottomColor: isDark ? "rgba(89, 137, 255, 0.02)" : "rgba(41, 98, 255, 0.02)",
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
      <div className="neo-panel p-5 text-xs text-[#45454f] dark:text-[#9c9cac]">
        1Y Price Chart ({ticker}): n/a (insufficient daily close history)
      </div>
    );
  }

  return (
    <section className="neo-panel p-4">
      <div className="mb-2.5 flex items-center justify-between text-xs">
        <span className="neo-eyebrow font-mono">
          {ticker} · 1Y Daily Close (TradingView Lightweight Charts)
        </span>
        <span className="font-mono text-[11px] font-semibold text-[#555562] dark:text-[#9c9cac] num-tabular">
          {history.length} sessions
        </span>
      </div>
      <div ref={containerRef} className="h-[250px] w-full" />
    </section>
  );
}
