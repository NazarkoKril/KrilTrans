"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { GpsPoint } from "@/app/api/gps/positions/route";

type Resp = { ok: boolean; demo?: boolean; points?: GpsPoint[] };

const readCache = (): GpsPoint[] => {
  try {
    const r = JSON.parse(localStorage.getItem("kt-gps-last") ?? "null") as Resp | null;
    return r?.ok ? (r.points ?? []) : [];
  } catch {
    return [];
  }
};

/** Легка «жива фура» на головній: без карти і 3D, лише SVG і CSS. Дані з того ж GPS, що й сторінка GPS. */
export function LiveTruck() {
  const [points, setPoints] = useState<GpsPoint[] | null>(null);
  const [i, setI] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stop = false;
    // Спершу останнє збережене (миттєво), потім свіже з сервера — коли сторінка вже показана.
    const t0 = setTimeout(() => {
      const c = readCache();
      if (!stop && c.length) setPoints(c);
    }, 0);
    const load = () =>
      fetch("/api/gps/positions", { cache: "no-store" })
        .then((r) => r.json() as Promise<Resp>)
        .then((r) => {
          if (stop) return;
          if (r.ok) setPoints(r.points ?? []);
          else setFailed(true);
        })
        .catch(() => !stop && setFailed(true));
    const idle = setTimeout(load, 300);
    const poll = setInterval(load, 60_000);
    return () => {
      stop = true;
      clearTimeout(t0);
      clearTimeout(idle);
      clearInterval(poll);
    };
  }, []);

  const moving = (points ?? []).filter((p) => p.moving).sort((a, b) => (b.speed ?? 0) - (a.speed ?? 0));
  useEffect(() => {
    if (moving.length < 2) return;
    const t = setInterval(() => setI((x) => x + 1), 5000);
    return () => clearInterval(t);
  }, [moving.length]);

  if (failed && !points) return null;
  const all = points ?? [];
  const p = moving.length ? moving[i % moving.length] : all[0];
  const go = Boolean(p?.moving);
  const speed = Math.round(p?.speed ?? 0);

  return (
    <Link
      href="/gps"
      className="tile-dark lt-card lift group relative block overflow-hidden p-5 sm:p-6"
      aria-label="Відкрити GPS"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm opacity-70">
            <span className="live-dot size-2 rounded-full bg-emerald-400" /> Зараз у дорозі
          </div>
          <div className="num mt-2 text-5xl">
            {points ? moving.length : "–"}
            <span className="ml-1 text-xl opacity-50">з {points ? all.length : "–"}</span>
          </div>
        </div>
        <span className="rounded-full bg-[rgb(128_128_128/0.22)] px-3 py-1 text-xs opacity-80 transition group-hover:opacity-100">
          Карта ↗
        </span>
      </div>

      <div className={`lt-scene ${go ? "is-go" : ""}`} style={{ "--spd": `${Math.max(0.35, 1.6 - speed / 70)}s` } as React.CSSProperties}>
        <div className="lt-road" />
        <svg key={p?.id} viewBox="0 0 260 96" className="lt-truck" aria-hidden>
          <ellipse cx="130" cy="88" rx="120" ry="4" fill="#000" opacity=".25" />
          <rect x="8" y="10" width="170" height="58" rx="4" fill="#e4e4e7" />
          <path d="M8 26h170M8 42h170M8 58h170" stroke="#a1a1aa" strokeWidth=".8" opacity=".6" />
          <rect x="8" y="68" width="236" height="7" fill="#3f3f46" />
          <path d="M248 68V26c0-8-5-14-13-16l-36-2c-7 0-10 5-10 11v49z" fill="#dc2626" />
          <path d="M241 25c0-5-3-8-8-8h-21v21h29z" fill="#bae6fd" opacity=".9" />
          <rect x="238" y="52" width="9" height="5" rx="1" fill="#fde68a" />
          {[40, 68, 214].map((x) => (
            <g key={x} className="lt-wheel" style={{ transformOrigin: `${x}px 78px` }}>
              <circle cx={x} cy="78" r="11" fill="#18181b" />
              <circle cx={x} cy="78" r="4.5" fill="#a1a1aa" />
              <path d={`M${x} 69v18M${x - 9} 78h18`} stroke="#52525b" strokeWidth="1.5" />
            </g>
          ))}
        </svg>
      </div>

      <div key={`t${p?.id}`} className="pop flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-semibold">{p?.title ?? "Завантажую…"}</div>
          <div className="truncate text-sm opacity-60">
            {p ? (p.driver ?? "водій не вказаний") : " "}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="num text-3xl">
            {go ? speed : 0}
            <span className="ml-1 text-sm opacity-50">км/год</span>
          </div>
          {p?.fuel != null && <div className="text-xs opacity-60">пального {Math.round(p.fuel)} л</div>}
        </div>
      </div>
    </Link>
  );
}
