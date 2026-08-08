import { clamp } from "../lib/utils";

interface RingGaugeProps {
  value: number;
  size?: number;
  color?: string;
  label?: string;
}

export function RingGauge({ value, size = 86, color = "var(--accent)", label }: RingGaugeProps) {
  const normalized = clamp(value);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - normalized / 100);
  return (
    <div className="ring-gauge" style={{ width: size, height: size }}>
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle className="ring-track" cx="40" cy="40" r={radius} />
        <circle
          className="ring-value"
          cx="40"
          cy="40"
          r={radius}
          stroke={color}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span><strong>{Math.round(normalized)}%</strong>{label && <small>{label}</small>}</span>
    </div>
  );
}
