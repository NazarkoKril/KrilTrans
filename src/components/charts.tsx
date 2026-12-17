"use client";

import { useId, useState } from "react";

export type Point = { label: string; value: number; hint?: string };

const fmt = (n: number, unit = "") => `${Math.round(n).toLocaleString("uk-UA")}${unit ? ` ${unit}` : ""}`;

/** Стовпчики: виростають знизу один за одним, під курсором — точне число. */
export function Bars({ data, unit = "", height = 180, highlightLast = true }: { data: Point[]; unit?: string; height?: number; highlightLast?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const shown = hover ?? data.length - 1;
  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2">
        <span className="num text-3xl">{fmt(data[shown]?.value ?? 0)}</span>
        <span className="text-sm text-zinc-400">{unit}</span>
        <span className="ml-auto text-xs text-zinc-500">{data[shown]?.hint ?? data[shown]?.label}</span>
      </div>
      <div className="flex items-end gap-1.5 sm:gap-2" style={{ height }} onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => {
          const on = hover === i || (hover == null && highlightLast && i === data.length - 1);
          return (
            <button
              key={i}
              type="button"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onClick={() => setHover(i)}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
              aria-label={`${d.hint ?? d.label}: ${fmt(d.value, unit)}`}
            >
              <span
                className={`bar-grow w-full rounded-lg transition-colors duration-200 ${on ? "bg-zinc-900" : "bg-zinc-200 hover:bg-zinc-300"}`}
                style={{ height: `${Math.max(2, (d.value / max) * 100)}%`, animationDelay: `${i * 45}ms` }}
              />
              <span className={`text-[10px] sm:text-[11px] ${on ? "font-semibold text-zinc-900" : "text-zinc-400"}`}>{d.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Лінія з заливкою: малюється зліва направо, точка йде за курсором. */
export function Line({ data, unit = "", height = 180 }: { data: Point[]; unit?: string; height?: number }) {
  const id = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const H = 200;
  const pad = 8;
  const max = Math.max(1, ...data.map((d) => d.value));
  const xs = (i: number) => pad + (i * (W - pad * 2)) / Math.max(1, data.length - 1);
  const ys = (v: number) => H - pad - (v / max) * (H - pad * 2 - 10);
  // Плавна крива (кардинальний сплайн).
  const pts = data.map((d, i) => [xs(i), ys(d.value)] as const);
  let path = pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
    path += ` C${x1 + (x2 - x0) / 6},${y1 + (y2 - y0) / 6} ${x2 - (x3 - x1) / 6},${y2 - (y3 - y1) / 6} ${x2},${y2}`;
  }
  const area = pts.length ? `${path} L${pts[pts.length - 1][0]},${H} L${pts[0][0]},${H} Z` : "";
  const shown = hover ?? data.length - 1;
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(((x - pad) / (W - pad * 2)) * (data.length - 1)))));
  };
  return (
    <div>
      <div className="mb-3 flex items-baseline gap-2">
        <span className="num text-3xl">{fmt(data[shown]?.value ?? 0)}</span>
        <span className="text-sm text-zinc-400">{unit}</span>
        <span className="ml-auto text-xs text-zinc-500">{data[shown]?.hint ?? data[shown]?.label}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full touch-none overflow-visible" style={{ height }} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="text-zinc-900">
          <path d={area} fill={`url(#g${id})`} className="chart-fade" />
          <path d={path} fill="none" stroke="currentColor" strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinecap="round" pathLength={1} className="chart-draw" />
          {pts[shown] && (
            <>
              <line x1={pts[shown][0]} x2={pts[shown][0]} y1={0} y2={H} stroke="currentColor" strokeOpacity={0.12} vectorEffect="non-scaling-stroke" />
              <circle cx={pts[shown][0]} cy={pts[shown][1]} r={5} fill="var(--paper)" stroke="currentColor" strokeWidth={2.5} vectorEffect="non-scaling-stroke" className="transition-all duration-150" />
            </>
          )}
        </g>
      </svg>
      <div className="mt-1.5 flex justify-between text-[10px] text-zinc-400 sm:text-[11px]">
        {data.map((d, i) => (
          <span key={i} className={i === shown ? "font-semibold text-zinc-900" : ""}>
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}
