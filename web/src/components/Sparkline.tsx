interface SparklineProps {
  values: number[];
  changePct?: number | null;
  width?: number;
  height?: number;
  label?: string;
}

const MAX_SPARK_POINTS = 48;

function sampleSeries(values: number[], maxPoints: number): number[] {
  if (values.length <= maxPoints) return values;
  const sampled: number[] = [];
  const lastIdx = values.length - 1;
  for (let i = 0; i < maxPoints; i += 1) {
    const idx = Math.round((i / (maxPoints - 1)) * lastIdx);
    sampled.push(values[idx]!);
  }
  return sampled;
}

export function Sparkline({
  values,
  changePct,
  width = 76,
  height = 22,
  label = "sparkline",
}: SparklineProps) {
  const clean = values.filter((v) => typeof v === "number" && Number.isFinite(v));

  if (clean.length < 2) {
    return (
      <span
        aria-label={`${label} unavailable`}
        className="inline-block font-mono text-[10px] text-[#8c877c] dark:text-[#666b77]"
      >
        n/a
      </span>
    );
  }

  const series = sampleSeries(clean, MAX_SPARK_POINTS);
  const first = series[0]!;
  const last = series[series.length - 1]!;
  const derivedChangePct = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;
  const effectiveChange = changePct === undefined ? derivedChangePct : changePct;

  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min;
  const pad = 2;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const points = series
    .map((val, idx) => {
      const x = pad + (idx / (series.length - 1)) * innerW;
      const y = span === 0 ? height / 2 : pad + innerH - ((val - min) / span) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const strokeClass =
    effectiveChange === null
      ? "stroke-champagne-600 dark:stroke-champagne-400"
      : effectiveChange >= 0
        ? "stroke-emerald-500"
        : "stroke-red-500";

  const signedLabel = `${derivedChangePct >= 0 ? "+" : ""}${derivedChangePct.toFixed(1)}%`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="shrink-0 overflow-visible"
    >
      <title>{`${label}: ${signedLabel} (${clean.length} pts)`}</title>
      <polyline
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
        className={strokeClass}
      />
    </svg>
  );
}
