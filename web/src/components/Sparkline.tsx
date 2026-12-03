interface SparklineProps {
  values: number[];
  changePct?: number | null;
  width?: number;
  height?: number;
  label?: string;
}

export function Sparkline({
  values,
  changePct = null,
  width = 76,
  height = 22,
  label = "sparkline",
}: SparklineProps) {
  if (values.length < 2) {
    return (
      <span
        aria-label={`${label} unavailable`}
        className="inline-block font-mono text-[10px] text-slate-400 dark:text-zinc-600"
      >
        n/a
      </span>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 2;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const points = values
    .map((val, idx) => {
      const x = pad + (idx / (values.length - 1)) * innerW;
      const y = pad + innerH - ((val - min) / span) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const strokeClass =
    changePct === null
      ? "stroke-champagne-600 dark:stroke-champagne-400"
      : changePct >= 0
        ? "stroke-emerald-500"
        : "stroke-red-500";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="shrink-0 overflow-visible"
    >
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
