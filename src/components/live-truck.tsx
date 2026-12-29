"use client";

import { gpsCacheKey } from "@/lib/gps-cache";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RIG_SVG, RIG_VIEWBOX } from "@/components/rig-svg";
import type { GpsPoint } from "@/app/api/gps/positions/route";

type Resp = { ok: boolean; demo?: boolean; points?: GpsPoint[] };

const readCache = (): GpsPoint[] => {
  try {
    const r = JSON.parse(localStorage.getItem(gpsCacheKey()) ?? "null") as Resp | null;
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
  const scene = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  // Коли картку прокрутили з екрана — анімацію зупиняємо, щоб не вантажити процесор.
  useEffect(() => {
    const el = scene.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, [points]);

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

      {/* Сцена не залежить від того, яку фуру показуємо: анімація йде безперервно, без перезапуску. */}
      <div ref={scene} className={`lt-scene ${moving.length && visible ? "is-go" : ""}`}>
        <div className="lt-road" />
        <svg viewBox={RIG_VIEWBOX} className="lt-truck" aria-hidden dangerouslySetInnerHTML={{ __html: RIG_SVG }} />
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
