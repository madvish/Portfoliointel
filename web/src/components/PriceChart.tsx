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
        background: { type: ColorType.Solid, color: isDark ? "#101218" : "#fdfcf9" },
        textColor: isDark ? "#9c968a" : "#645d52",
      },
      grid: {
        vertLines: { color: isDark ? "#1d212b" : "#ebe5da" },
        horzLines: { color: isDark ? "#1d212b" : "#ebe5da" },
      },
      rightPriceScale: {
        borderColor: isDark ? "#262b38" : "#ddd5c7",
      },
      timeScale: {
        borderColor: isDark ? "#262b38" : "#ddd5c7",
      },
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor: isDark ? "#c8a464" : "#a88342",
      topColor: isDark ? "rgba(200, 164, 100, 0.28)" : "rgba(168, 131, 66, 0.24)",
      bottomColor: isDark ? "rgba(200, 164, 100, 0.02)" : "rgba(168, 131, 66, 0.02)",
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
      <div className="lux-panel p-5 text-xs text-[#787164] dark:text-[#8f897d]">
        1Y Price Chart ({ticker}): n/a (insufficient daily close history)
      </div>
    );
  }

  return (
    <section className="lux-panel p-4">
      <div className="mb-2.5 flex items-center justify-between text-xs">
        <span className="lux-eyebrow font-mono">
          {ticker} · 1Y Daily Close (TradingView Lightweight Charts)
        </span>
        <span className="font-mono text-[11px] text-[#787164] dark:text-[#8c877c] num-tabular">
          {history.length} sessions
        </span>
      </div>
      <div ref={containerRef} className="h-[250px] w-full" />
    </section>
  );
}
