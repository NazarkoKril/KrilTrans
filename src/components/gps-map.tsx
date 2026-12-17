"use client";

import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Map as LMap, LayerGroup } from "leaflet";
import type { GpsPoint } from "@/app/api/gps/positions/route";
import type { FtDay } from "@/lib/integrations/freetrack";
import { ALARM_TYPES, alarmStyle, inArea, resolveAlarms, type Alarm, type AlarmArea } from "@/lib/air-alarms";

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

type Resp = { ok: boolean; demo?: boolean; at?: string; points?: GpsPoint[]; alarms?: Alarm[] | null; error?: string };
type DayResp = { ok: boolean; demo?: boolean; day?: FtDay; error?: string };

/** «10год, 7хв, 55с.» → «10 год 7 хв» */
const shortDur = (s: string | null) => {
  if (!s) return "—";
  const h = s.match(/(\d+)\s*(год|h)/i)?.[1];
  const m = s.match(/(\d+)\s*(хв|min|m\b)/i)?.[1];
  const d = s.match(/(\d+)\s*(дн|d\b|day)/i)?.[1];
  const parts = [d && `${d} дн`, h && `${h} год`, m && `${m} хв`].filter(Boolean);
  return parts.length ? parts.join(" ") : s;
};
const n1 = (s: string | null) => {
  const v = s?.match(/-?\d+(?:[.,]\d+)?/)?.[0];
  return v == null ? null : Number(v.replace(",", "."));
};

function Row({ k, v, tone = "" }: { k: string; v: string; tone?: string }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{k}</dt>
      <dd className={`font-medium ${tone}`}>{v}</dd>
    </div>
  );
}

/** Показувати тривоги чи ні — пам'ятаємо в браузері. */
const alarmPref = {
  get: () => localStorage.getItem("kt-alarms") !== "0",
  set(v: boolean) {
    localStorage.setItem("kt-alarms", v ? "1" : "0");
    window.dispatchEvent(new Event("kt-alarms"));
  },
  subscribe(cb: () => void) {
    window.addEventListener("kt-alarms", cb);
    return () => window.removeEventListener("kt-alarms", cb);
  },
};

/** Звіт за сьогодні по вибраній фурі. */
function DayReport({ id }: { id: number }) {
  const [r, setR] = useState<{ id: number; resp: DayResp } | null>(null);
  useEffect(() => {
    let stop = false;
    fetch(`/api/gps/day?id=${id}`, { cache: "no-store" })
      .then((x) => x.json() as Promise<DayResp>)
      .catch(() => ({ ok: false, error: "Немає зв'язку з сервером" }))
      .then((resp) => !stop && setR({ id, resp }));
    return () => {
      stop = true;
    };
  }, [id]);
  if (!r || r.id !== id) return <div className="mt-3 text-xs text-zinc-500">Рахую звіт за сьогодні…</div>;
  const { resp } = r;
  if (!resp.ok || !resp.day) return <div className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-800">Звіт за сьогодні: {resp.error}</div>;
  const d = resp.day;
  const known = [d.distance, d.moving, d.fuelStart, d.used].some(Boolean);
  if (!known)
    return (
      <div className="mt-3 text-xs text-zinc-500">
        Звіт за сьогодні: FreeTrack не дав даних.
        {d.raw.length > 0 && <div className="mt-1">{d.raw.slice(0, 12).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>}
      </div>
    );
  const per100 = n1(d.consumption);
  const drained = n1(d.drained);
  return (
    <div className="mt-3 border-t border-zinc-100 pt-3">
      <div className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">Сьогодні{resp.demo ? " · демо" : ""}</div>
      <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
        <Row k="Проїхала" v={d.distance ? `${Math.round(n1(d.distance) ?? 0)} км` : "—"} />
        <Row k="В русі" v={shortDur(d.moving)} />
        <Row k={`Стояла${d.stops ? ` (${d.stops})` : ""}`} v={shortDur(d.parking)} />
        <Row k="Пального зранку" v={d.fuelStart ? `${Math.round(n1(d.fuelStart) ?? 0)} л` : "—"} />
        <Row k="Заправлено" v={d.refueled ? `${Math.round(n1(d.refueled) ?? 0)} л` : "—"} />
        <Row k="Злито" v={drained ? `${Math.round(drained)} л` : "0"} tone={drained ? "text-rose-600" : ""} />
        <Row k="Витрачено" v={d.used ? `${Math.round(n1(d.used) ?? 0)} л` : "—"} />
        <Row k="На 100 км" v={per100 != null ? `${per100.toLocaleString("uk-UA", { maximumFractionDigits: 1 })} л` : "—"} />
        <Row k="Зараз" v={d.fuelEnd ? `${Math.round(n1(d.fuelEnd) ?? 0)} л` : "—"} />
      </dl>
    </div>
  );
}

/** Карта з фурами: дані з FreeTrack через наш сервер, оновлення кожні 20 секунд. */
export function GpsMap() {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const fitted = useRef(false);
  const alarmLayer = useRef<LayerGroup | null>(null);
  const [data, setData] = useState<Resp | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [resolved, setResolved] = useState<AlarmArea[]>([]);
  const showAlarms = useSyncExternalStore(alarmPref.subscribe, alarmPref.get, () => true);
  const alarmSig = JSON.stringify(data?.alarms ?? null);
  const hasAlarms = Boolean(data?.alarms?.length);
  const areas = useMemo(() => (hasAlarms ? resolved : []), [hasAlarms, resolved]);

  // Межі тривог підвантажуємо лише коли список тривог змінився.
  useEffect(() => {
    const list = JSON.parse(alarmSig) as Alarm[] | null;
    if (!list?.length) return;
    let stop = false;
    resolveAlarms(list).then((a) => !stop && setResolved(a));
    return () => {
      stop = true;
    };
  }, [alarmSig]);

  useEffect(() => {
    (async () => {
      const L = (await import("leaflet")).default;
      if (!map.current) return;
      if (!alarmLayer.current) {
        map.current.createPane("alarms").style.zIndex = "350";
        alarmLayer.current = L.layerGroup().addTo(map.current);
      }
      alarmLayer.current.clearLayers();
      if (showAlarms) for (const a of areas) L.geoJSON(a.feature, { ...alarmStyle(a), pane: "alarms" }).addTo(alarmLayer.current);
    })();
  }, [areas, showAlarms, data]);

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
    const t = setInterval(load, 20_000);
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
  const alarmAt = (p: GpsPoint) => areas.find((a) => inArea(p.lat, p.lng, a));
  const selAlarm = sel ? alarmAt(sel) : undefined;
  const toggleAlarms = () => alarmPref.set(!showAlarms);
  const alarmLabel = (a: AlarmArea) => `${ALARM_TYPES[a.alerts[0].type].label} · ${a.name}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100">
        <div ref={box} className="h-[55vh] min-h-72 w-full lg:h-[70vh]" />
        <button onClick={toggleAlarms} className={`absolute top-12 right-3 z-[500] rounded-full px-3 py-1 text-xs shadow ${showAlarms ? "bg-rose-600 text-white" : "bg-white/90 text-zinc-600"}`}>
          Тривоги{data?.alarms ? `: ${areas.length}` : ""}
        </button>
        <div className="pointer-events-none absolute top-3 right-3 z-[500] rounded-full bg-white/90 px-3 py-1 text-xs text-zinc-600 shadow">
          {data == null ? "Завантажую…" : data.ok ? `${data.demo ? "Демо · " : ""}оновлено ${new Date(data.at!).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}` : "Помилка"}
        </div>
        {data && !data.ok && (
          <div className="absolute inset-x-3 bottom-3 z-[500] rounded-xl bg-rose-50 p-3 text-sm text-rose-800 shadow">{data.error}</div>
        )}
        {sel && (
          <div className="absolute inset-x-3 bottom-3 z-[500] max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:right-auto sm:w-96">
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
              {selAlarm && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-white">⚠ {alarmLabel(selAlarm)}</span>}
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
            <DayReport id={sel.id} />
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
                <span className={`block truncate text-xs ${active === p.id ? "text-white/70" : "text-zinc-500"}`}>
                  {alarmAt(p) ? <span className={active === p.id ? "text-rose-300" : "font-medium text-rose-600"}>⚠ тривога · </span> : null}
                  {p.driver ?? "—"}
                </span>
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
