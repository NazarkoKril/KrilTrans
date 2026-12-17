"use client";

import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Map as LMap, LayerGroup } from "leaflet";
import type { GpsPoint } from "@/app/api/gps/positions/route";

/** 1 год 20 хв / 3 дн 4 год / 12 хв */
function dur(sec: number | null) {
  if (sec == null || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d) return `${d} дн${h ? ` ${h} год` : ""}`;
  if (h) return `${h} год${m % 60 ? ` ${m % 60} хв` : ""}`;
  return `${m} хв`;
}

/** «їде · 74 км/год» або «стоянка 3 год 10 хв» */
function state(p: GpsPoint) {
  if (p.moving) return `їде${p.speed ? ` · ${Math.round(p.speed)} км/год` : ""}`;
  const what = p.motion === 0 ? "коротка зупинка" : "стоянка";
  const t = dur(p.stopSec);
  return t ? `${what} ${t}` : what;
}

const fmt = (n: number | null, digits = 0) => (n == null ? "—" : n.toLocaleString("uk-UA", { maximumFractionDigits: digits }));

/** Напруга бортової мережі фури: 24-вольтова система, нижче ~23 В — варто глянути акумулятор. */
const powerTone = (v: number | null) => (v == null ? "" : v < 23 ? "text-rose-600" : v < 24.5 ? "text-amber-600" : "text-emerald-700");

type Resp = { ok: boolean; demo?: boolean; at?: string; points?: GpsPoint[]; error?: string };

/** Карта з фурами: дані з FreeTrack через наш сервер, оновлення кожні 30 секунд. */
export function GpsMap() {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const fitted = useRef(false);
  const [data, setData] = useState<Resp | null>(null);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = (await (await fetch("/api/gps/positions", { cache: "no-store" })).json()) as Resp;
        if (!stop) setData(r);
      } catch {
        if (!stop) setData({ ok: false, error: "Немає зв'язку з сервером" });
      }
    };
    load();
    const t = setInterval(load, 30_000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current) return;
      if (!map.current) {
        map.current = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([49.0, 31.4], 6);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "© OpenStreetMap" }).addTo(map.current);
        layer.current = L.layerGroup().addTo(map.current);
        // Здалеку — лише 4 цифри номера, щоб підписи не налазили; ближче — повний номер і швидкість.
        const zoomClass = () => box.current?.classList.toggle("gps-far", map.current!.getZoom() < 9);
        map.current.on("zoomend", zoomClass);
        zoomClass();
      }
      const pts = data?.points ?? [];
      layer.current!.clearLayers();
      for (const p of pts) {
        const icon = L.divIcon({
          className: "",
          iconSize: [0, 0],
          html: `<div class="gps-pin ${p.moving ? "is-moving" : ""}"><span class="gps-arrow" style="transform:rotate(${p.angle ?? 0}deg)"></span><span class="gps-label gps-full">${p.title.replace(/</g, "")}${p.moving && p.speed ? ` · ${Math.round(p.speed)}` : ""}</span><span class="gps-label gps-short">${(p.title.match(/\d{4}/)?.[0] ?? p.title.slice(0, 6)).replace(/</g, "")}</span></div>`,
        });
        L.marker([p.lat, p.lng], { icon }).on("click", () => setActive(p.id)).addTo(layer.current!);
      }
      if (pts.length && !fitted.current) {
        map.current.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 9 });
        fitted.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data]);

  useEffect(() => () => void map.current?.remove(), []);

  const focus = async (p: GpsPoint) => {
    setActive(p.id);
    map.current?.setView([p.lat, p.lng], 12);
  };

  const pts = [...(data?.points ?? [])].sort((a, b) => Number(b.moving) - Number(a.moving) || a.title.localeCompare(b.title));
  const sel = pts.find((p) => p.id === active);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100">
        <div ref={box} className="h-[55vh] min-h-72 w-full lg:h-[70vh]" />
        <div className="pointer-events-none absolute top-3 right-3 z-[500] rounded-full bg-white/90 px-3 py-1 text-xs text-zinc-600 shadow">
          {data == null ? "Завантажую…" : data.ok ? `${data.demo ? "Демо · " : ""}оновлено ${new Date(data.at!).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}` : "Помилка"}
        </div>
        {data && !data.ok && (
          <div className="absolute inset-x-3 bottom-3 z-[500] rounded-xl bg-rose-50 p-3 text-sm text-rose-800 shadow">{data.error}</div>
        )}
        {sel && (
          <div className="absolute inset-x-3 bottom-3 z-[500] rounded-2xl bg-white p-4 shadow-xl sm:right-auto sm:w-80">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-lg font-semibold">{sel.title}</div>
                <div className="text-sm text-zinc-500">{sel.driver ?? "водій не вказаний"}</div>
              </div>
              <button onClick={() => setActive(null)} className="btn-ghost px-2 py-0.5 text-xs">✕</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-sm">
              <span className={`rounded-full px-2 py-0.5 ${sel.moving ? "bg-emerald-100 text-emerald-800" : "bg-zinc-100 text-zinc-700"}`}>{state(sel)}</span>
              {sel.ignition != null && <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-700">запалювання {sel.ignition ? "увімк." : "вимк."}</span>}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <div>
                <dt className="text-xs text-zinc-500">Пальне</dt>
                <dd className="font-medium">{sel.fuel == null ? "—" : `${fmt(sel.fuel)} л${sel.fuelCap ? ` з ${fmt(sel.fuelCap)}` : ""}`}</dd>
                {sel.fuel != null && sel.fuelCap ? (
                  <div className="mt-1 h-1.5 rounded-full bg-zinc-100">
                    <div className={`h-full rounded-full ${sel.fuel / sel.fuelCap < 0.2 ? "bg-rose-500" : sel.fuel / sel.fuelCap < 0.5 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, (sel.fuel / sel.fuelCap) * 100)}%` }} />
                  </div>
                ) : null}
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Живлення</dt>
                <dd className={`font-medium ${powerTone(sel.power)}`}>{sel.power == null ? "—" : `${fmt(sel.power, 1)} В`}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Пробіг</dt>
                <dd className="font-medium">{sel.odometer == null ? "—" : `${fmt(sel.odometer)} км`}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Оберти</dt>
                <dd className="font-medium">{sel.rpm == null ? "—" : fmt(sel.rpm)}</dd>
              </div>
            </dl>
            {sel.updated && <div className="mt-2 text-xs text-zinc-500">Дані від трекера: {sel.updated}</div>}
            <div className="mt-3 flex gap-2 text-sm">
              <a className="btn-ghost" href={`https://www.google.com/maps?q=${sel.lat},${sel.lng}`} target="_blank" rel="noreferrer">Google Maps ↗</a>
              {sel.vehicleId && <Link className="btn-ghost" href={`/fleet/${sel.vehicleId}`}>Картка фури</Link>}
            </div>
          </div>
        )}
      </div>
      <ul className="space-y-1.5 lg:max-h-[70vh] lg:overflow-y-auto">
        {data?.ok && pts.length === 0 && <li className="rounded-xl bg-white p-4 text-sm text-zinc-500 ring-1 ring-zinc-200">FreeTrack не повернув жодної машини.</li>}
        {pts.map((p) => (
          <li key={p.id}>
            <button onClick={() => focus(p)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 transition ${active === p.id ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white ring-zinc-200 hover:ring-zinc-300"}`}>
              <span className={`size-2.5 shrink-0 rounded-full ${p.moving ? "bg-emerald-500" : "bg-zinc-400"}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.title}</span>
                <span className={`block truncate text-xs ${active === p.id ? "text-white/70" : "text-zinc-500"}`}>{p.driver ?? "—"}</span>
              </span>
              <span className={`shrink-0 text-right text-xs ${active === p.id ? "text-white/80" : "text-zinc-500"}`}>
                <span className="block">{p.moving ? `${p.speed ? Math.round(p.speed) : "—"} км/г` : `стоїть${p.stopSec ? ` ${dur(p.stopSec)}` : ""}`}</span>
                <span className="block">
                  {p.fuel != null && `⛽ ${fmt(p.fuel)} л`}
                  {p.fuel != null && p.power != null && " · "}
                  {p.power != null && <span className={active === p.id ? "" : powerTone(p.power)}>{fmt(p.power, 1)} В</span>}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
