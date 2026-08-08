import { useId } from "react";

interface SparklineProps {
  values: number[];
  color?: string;
  height?: number;
  fill?: boolean;
  max?: number;
}

export function Sparkline({ values, color = "var(--accent)", height = 72, fill = true, max }: SparklineProps) {
  const id = useId().replace(/:/g, "");
  const width = 320;
  const safeValues = values.length > 1 ? values : [0, values[0] ?? 0];
  const upper = max ?? Math.max(...safeValues, 1);
  const lower = Math.min(...safeValues, 0);
  const range = Math.max(upper - lower, 1);
  const points = safeValues.map((value, index) => {
    const x = (index / (safeValues.length - 1)) * width;
    const y = height - ((value - lower) / range) * (height - 8) - 4;
    return [x, y] as const;
  });
  const line = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
  const area = `0,${height} ${line} ${width},${height}`;

  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill && <polygon points={area} fill={`url(#${id})`} />}
      <polyline points={line} fill="none" stroke={color} strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
