import type { ReactNode } from "react";

interface CardProps {
  label: string;
  value: string;
  unit: string;
  color: string;
  icon?: ReactNode;
  sub?: string;
  bar?: number; // 0..100
}

/** Tarjeta de lectura estilo HMI con barra analógica */
export function ReadoutCard({ label, value, unit, color, icon, sub, bar }: CardProps) {
  return (
    <div
      className="group/card relative rounded-md border border-line bg-ink-950/55 px-3 py-2.5 transition-all duration-300 hover:-translate-y-0.5 hover:bg-ink-950/80"
      style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.03)" }}
      onMouseEnter={(e) => (e.currentTarget.style.borderColor = `${color}66`)}
      onMouseLeave={(e) => (e.currentTarget.style.borderColor = "")}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="font-mono text-[9px] font-medium tracking-[0.18em] text-dim uppercase">{label}</span>
        {icon && <span style={{ color: `${color}cc` }}>{icon}</span>}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="font-mono text-[22px] leading-none font-semibold tabular-nums" style={{ color }}>
          {value}
        </span>
        <span className="font-mono text-[11px] text-mist">{unit}</span>
      </div>
      {sub && <div className="mt-1 truncate font-mono text-[9px] text-dim">{sub}</div>}
      {bar !== undefined && (
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-700">
          <div
            className="h-full rounded-full transition-all duration-700 ease-out"
            style={{ width: `${Math.min(100, Math.max(0, bar))}%`, background: color, boxShadow: `0 0 6px ${color}` }}
          />
        </div>
      )}
    </div>
  );
}

interface SparkProps {
  data: number[];
  color: string;
  label: string;
  display: string;
  unitLabel: string;
  fixedMin?: number;
  fixedMax?: number;
}

/** Mini-tendencia en tiempo real */
export function Sparkline({ data, color, label, display, unitLabel, fixedMin, fixedMax }: SparkProps) {
  const W = 220;
  const H = 52;
  const pad = 4;
  const src = data.length >= 2 ? data : [...data, ...(data.length === 1 ? [data[0]] : [0, 0])];
  let min = fixedMin ?? Math.min(...src);
  let max = fixedMax ?? Math.max(...src);
  if (max - min < 1e-6) {
    max += 1;
    min -= 1;
  }
  const pts = src.map((v, i) => {
    const x = pad + (i / (src.length - 1)) * (W - pad * 2);
    const y = H - pad - ((v - min) / (max - min)) * (H - pad * 2);
    return [x, y] as const;
  });
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `M${pts[0][0]},${H - pad} L${line.replace(/ /g, " L")} L${pts[pts.length - 1][0]},${H - pad} Z`;
  const last = pts[pts.length - 1];

  return (
    <div className="rounded-md border border-line bg-ink-950/55 p-3 transition-colors hover:border-linebright">
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="font-mono text-[9px] tracking-[0.18em] text-dim uppercase">{label}</span>
        <span className="font-mono text-[13px] font-semibold tabular-nums" style={{ color }}>
          {display} <span className="text-[9px] font-normal text-mist">{unitLabel}</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-14 w-full" preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1={pad} x2={W - pad} y1={H * f} y2={H * f} stroke="#1c3a5e" strokeWidth="0.5" strokeDasharray="3 4" />
        ))}
        <path d={area} fill={color} opacity="0.13" />
        <polyline points={line} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        <circle cx={last[0]} cy={last[1]} r="2.6" fill={color} className="led-fast" style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
      </svg>
      <div className="mt-1 flex justify-between font-mono text-[8.5px] text-dim">
        <span>mín {min.toFixed(0)}</span>
        <span>hace 3 min · ahora</span>
        <span>máx {max.toFixed(0)}</span>
      </div>
    </div>
  );
}
