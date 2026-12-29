"use client";

import { gpsCacheKey } from "@/lib/gps-cache";
import "leaflet/dist/leaflet.css";
import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { Map as LMap, LayerGroup } from "leaflet";
import type { GpsPoint } from "@/app/api/gps/positions/route";
import type { FtDay } from "@/lib/integrations/freetrack";
import {
  ALARM_TYPES,
  alarmStyle,
  inArea,
  resolveAlarms,
  type Alarm,
  type AlarmArea,
} from "@/lib/air-alarms";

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
  if (p.moving)
    return `їде${p.speed ? ` · ${Math.round(p.speed)} км/год` : ""}`;
  const what = p.motion === 0 ? "коротка зупинка" : "стоянка";
  const t = dur(p.stopSec);
  return t ? `${what} ${t}` : what;
}

const fmt = (n: number | null, digits = 0) =>
  n == null
    ? "—"
    : n.toLocaleString("uk-UA", { maximumFractionDigits: digits });

/** Напруга бортової мережі фури: 24-вольтова система, нижче ~23 В — варто глянути акумулятор. */
const powerTone = (v: number | null) =>
  v == null
    ? ""
    : v < 23
      ? "text-rose-600"
      : v < 24.5
        ? "text-amber-600"
        : "text-emerald-700";

type Resp = {
  ok: boolean;
  demo?: boolean;
  at?: string;
  points?: GpsPoint[];
  alarms?: Alarm[] | null;
  error?: string;
  warning?: string;
};
type DayResp = { ok: boolean; demo?: boolean; day?: FtDay; error?: string };

/** «10год, 7хв, 55с.» → «10 год 7 хв» */
const shortDur = (s: string | null) => {
  if (!s) return "—";
  const h = s.match(/(\d+)\s*(год|h)/i)?.[1];
  const m = s.match(/(\d+)\s*(хв|min|m\b)/i)?.[1];
  const d = s.match(/(\d+)\s*(дн|d\b|day)/i)?.[1];
  const parts = [d && `${d} дн`, h && `${h} год`, m && `${m} хв`].filter(
    Boolean,
  );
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

const kyivDate = (offsetDays = 0) =>
  new Date(Date.now() - offsetDays * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Europe/Kyiv",
  });

/** Звіт за день по вибраній фурі: сьогодні, вчора або будь-яка дата. */
type DayRoute = Pick<FtDay, "route" | "parkings" | "fuelEvents">;

function DayReport({
  id,
  onRoute,
}: {
  id: number;
  onRoute: (r: DayRoute | null) => void;
}) {
  const today = kyivDate();
  const [date, setDate] = useState(today);
  const [r, setR] = useState<{ key: string; resp: DayResp } | null>(null);
  const key = `${id}:${date}`;
  useEffect(() => {
    let stop = false;
    fetch(`/api/gps/day?id=${id}&date=${date}`, { cache: "no-store" })
      .then((x) => x.json() as Promise<DayResp>)
      .catch((): DayResp => ({ ok: false, error: "Немає зв'язку з сервером" }))
      .then((resp) => {
        if (stop) return;
        setR({ key: `${id}:${date}`, resp });
        onRoute(resp.ok && resp.day?.route?.length ? resp.day : null);
      });
    return () => {
      stop = true;
      onRoute(null);
    };
  }, [id, date, onRoute]);

  const yesterday = kyivDate(1);
  const chip = (d: string, label: string) => (
    <button
      onClick={() => setDate(d)}
      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${date === d ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"}`}
    >
      {label}
    </button>
  );
  const head = (
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
      {chip(today, "Сьогодні")}
      {chip(yesterday, "Вчора")}
      <input
        type="date"
        value={date}
        max={today}
        onChange={(e) => e.target.value && setDate(e.target.value)}
        className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-700"
      />
    </div>
  );

  let body: React.ReactNode;
  if (!r || r.key !== key)
    body = <div className="text-xs text-zinc-500">Рахую звіт…</div>;
  else if (!r.resp.ok || !r.resp.day)
    body = (
      <div className="rounded-lg bg-rose-50 p-2 text-xs break-words text-rose-800">
        {r.resp.error}
      </div>
    );
  else {
    const d = r.resp.day;
    if (![d.distance, d.moving, d.fuelStart, d.used].some(Boolean))
      body = (
        <div className="text-xs text-zinc-500">
          FreeTrack не дав звіту за цей день.
          {d.raw.length > 0 && (
            <div className="mt-1">
              {d.raw
                .slice(0, 12)
                .map(([k, v]) => `${k}: ${v}`)
                .join(" · ")}
            </div>
          )}
          {d.debug && (
            <details className="mt-1">
              <summary className="cursor-pointer">
                Технічні подробиці (для виправлення)
              </summary>
              <pre className="mt-1 max-h-40 overflow-auto rounded bg-zinc-50 p-2 text-[10px] whitespace-pre-wrap">
                {d.debug}
              </pre>
            </details>
          )}
        </div>
      );
    else {
      const per100 = n1(d.consumption);
      const drained = n1(d.drained);
      const l = (v: string | null) => (v ? `${Math.round(n1(v) ?? 0)} л` : "—");
      body = (
        <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
          <Row
            k="Проїхала"
            v={d.distance ? `${Math.round(n1(d.distance) ?? 0)} км` : "—"}
          />
          <Row k="В русі" v={shortDur(d.moving)} />
          <Row
            k={`Стояла${d.stops ? ` (${d.stops})` : ""}`}
            v={shortDur(d.parking)}
          />
          <Row k="Пального на початку" v={l(d.fuelStart)} />
          <Row k="Заправлено" v={l(d.refueled)} />
          <Row
            k="Злито"
            v={drained ? `${Math.round(drained)} л` : "0"}
            tone={drained ? "text-rose-600" : ""}
          />
          <Row k="Витрачено" v={l(d.used)} />
          <Row
            k="На 100 км"
            v={
              per100 != null
                ? `${per100.toLocaleString("uk-UA", { maximumFractionDigits: 1 })} л`
                : "—"
            }
          />
          <Row k="В кінці" v={l(d.fuelEnd)} />
        </dl>
      );
    }
  }
  return (
    <div className="mt-3 border-t border-zinc-100 pt-3">
      {head}
      {r?.resp.demo && (
        <div className="mb-1 text-[11px] text-zinc-400">демо</div>
      )}
      {body}
    </div>
  );
}

/** Останні дані GPS у браузері: показуємо їх одразу, поки сервер тягне свіжі. */
let cacheStr: string | null = null;
let cacheVal: Resp | null = null;
const gpsCache = {
  get(): Resp | null {
    const s = localStorage.getItem(gpsCacheKey());
    if (s !== cacheStr) {
      cacheStr = s;
      try {
        cacheVal = s ? (JSON.parse(s) as Resp) : null;
      } catch {
        cacheVal = null;
      }
    }
    return cacheVal;
  },
  save(r: Resp) {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith("kt-gps-last") && k !== gpsCacheKey()) localStorage.removeItem(k);
      localStorage.setItem(gpsCacheKey(), JSON.stringify(r));
    } catch {
      /* немає місця — не страшно */
    }
  },
  subscribe: () => () => {},
};

/** Число, що плавно «набігає» до нового значення. */
function CountUp({ value, digits = 0 }: { value: number; digits?: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown.toLocaleString("uk-UA", { maximumFractionDigits: digits, minimumFractionDigits: 0 })}</>;
}

function Skeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${i === 0 ? "tile-dark" : "tile"} h-[118px] p-5`}>
            <div className="skel h-3 w-20 rounded-full" />
            <div className="skel mt-5 h-8 w-24 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function GpsMap() {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const fitted = useRef(false);
  const alarmLayer = useRef<LayerGroup | null>(null);
  const [fresh, setData] = useState<Resp | null>(null);
  const cached = useSyncExternalStore(gpsCache.subscribe, gpsCache.get, () => null);
  // Поки свіжі дані їдуть — показуємо останні збережені, щоб екран не був порожнім.
  const data: Resp | null = fresh?.ok ? fresh : (cached ?? fresh);
  const failed = fresh && !fresh.ok ? fresh.error : (fresh?.warning ?? null);
  const fromCache = !fresh?.ok && Boolean(cached);
  const markers = useRef(new Map<number, import("leaflet").Marker>());
  const [active, setActive] = useState<number | null>(null);
  const [route, setRoute] = useState<DayRoute | null>(null);
  const routeLayer = useRef<LayerGroup | null>(null);

  // Маршрут за день: лінія малюється, фура «їде» по ній, стоянки і заправки — значками.
  useEffect(() => {
    let raf = 0;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !map.current) return;
      if (!routeLayer.current) {
        map.current.createPane("route").style.zIndex = "420";
        routeLayer.current = L.layerGroup().addTo(map.current);
      }
      const g = routeLayer.current;
      g.clearLayers();
      const pts = route?.route ?? [];
      if (pts.length < 2) return;
      const ll = pts.map(([a, b]) => [a, b] as [number, number]);
      L.polyline(ll, { pane: "route", color: "#18181b", weight: 7, opacity: 0.12, lineCap: "round" }).addTo(g);
      const line = L.polyline(ll, {
        pane: "route",
        color: "#2563eb",
        weight: 4,
        lineCap: "round",
        lineJoin: "round",
        className: "route-draw",
      }).addTo(g);
      const path = line.getElement() as SVGPathElement | undefined;
      if (path) {
        const len = path.getTotalLength();
        path.style.setProperty("--len", String(len));
      }
      const time = (ms: number) =>
        new Date(ms).toLocaleTimeString("uk-UA", { timeZone: "Europe/Kyiv", hour: "2-digit", minute: "2-digit" });
      const tip = () => ({ direction: "top" as const, offset: [0, -10] as [number, number] });
      const secDur = (sec: number) => {
        const h = Math.floor(sec / 3600);
        const m = Math.round((sec % 3600) / 60);
        return h ? `${h} год ${m} хв` : `${m} хв`;
      };
      L.circleMarker(ll[0], { pane: "route", radius: 6, color: "#fff", weight: 2, fillColor: "#16a34a", fillOpacity: 1 })
        .bindTooltip(`Старт · ${time(pts[0][2])}`, tip())
        .addTo(g);
      L.circleMarker(ll[ll.length - 1], { pane: "route", radius: 6, color: "#fff", weight: 2, fillColor: "#18181b", fillOpacity: 1 })
        .bindTooltip(`Кінець · ${time(pts[pts.length - 1][2])}`, tip())
        .addTo(g);
      for (const p of route?.parkings ?? [])
        L.marker([p.lat, p.lng], {
          pane: "route",
          icon: L.divIcon({ className: "", iconSize: [0, 0], html: '<div class="route-ico route-p">P</div>' }),
        })
          .bindTooltip(`Стоянка з ${time(p.at)}${p.sec ? ` · ${secDur(p.sec)}` : ""}`, tip())
          .addTo(g);
      for (const f of route?.fuelEvents ?? [])
        L.marker([f.lat, f.lng], {
          pane: "route",
          icon: L.divIcon({
            className: "",
            iconSize: [0, 0],
            html: `<div class="route-ico ${f.kind === "drain" ? "route-drain" : "route-fuel"}">${f.kind === "drain" ? "!" : "⛽"}</div>`,
          }),
        })
          .bindTooltip(
            `${f.kind === "drain" ? "Злив" : "Заправка"} · ${time(f.at)}${f.liters ? ` · ${Math.round(f.liters)} л` : ""}`,
            tip(),
          )
          .addTo(g);
      const truck = L.marker(ll[0], {
        pane: "route",
        interactive: false,
        icon: L.divIcon({ className: "", iconSize: [0, 0], html: '<div class="route-truck"><span></span></div>' }),
      }).addTo(g);
      // Картка фури зліва внизу закриває частину карти — відступаємо від неї.
      const wide = (box.current?.clientWidth ?? 0) > 700;
      map.current.fitBounds(line.getBounds(), {
        paddingTopLeft: [wide ? 440 : 30, 60],
        paddingBottomRight: [40, wide ? 40 : Math.round((box.current?.clientHeight ?? 0) * 0.55)],
        maxZoom: 13,
      });
      // Фура проходить увесь маршрут за ~6 с і лишається в кінці.
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const total = reduce ? 1 : 6000;
      const start = performance.now() + 500;
      const step = (t: number) => {
        const k = Math.max(0, Math.min(1, (t - start) / total));
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        const f = e * (ll.length - 1);
        const i = Math.min(ll.length - 2, Math.floor(f));
        const r = f - i;
        truck.setLatLng([
          ll[i][0] + (ll[i + 1][0] - ll[i][0]) * r,
          ll[i][1] + (ll[i + 1][1] - ll[i][1]) * r,
        ]);
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [route]);
  const [resolved, setResolved] = useState<AlarmArea[]>([]);
  const showAlarms = useSyncExternalStore(
    alarmPref.subscribe,
    alarmPref.get,
    () => true,
  );
  const alarmSig = JSON.stringify(data?.alarms ?? null);
  const hasAlarms = Boolean(data?.alarms?.length);
  const areas = useMemo(
    () => (hasAlarms ? resolved : []),
    [hasAlarms, resolved],
  );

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
      if (showAlarms)
        for (const a of areas)
          L.geoJSON(a.feature, { ...alarmStyle(a), pane: "alarms" }).addTo(
            alarmLayer.current,
          );
    })();
  }, [areas, showAlarms, data]);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = (await (
          await fetch("/api/gps/positions", { cache: "no-store" })
        ).json()) as Resp;
        if (stop) return;
        setData(r);
        if (r.ok) {
          gpsCache.save(r);
          // Сервер віддав збережене — за кілька секунд прийдуть свіжі.
          if (r.at && Date.now() - Date.parse(r.at) > 25_000) setTimeout(() => !stop && load(), 4000);
        }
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
        map.current = L.map(box.current, {
          zoomControl: true,
          attributionControl: true,
        }).setView([49.0, 31.4], 6);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 18,
          attribution: "© OpenStreetMap",
        }).addTo(map.current);
        layer.current = L.layerGroup().addTo(map.current);
        // Здалеку — лише 4 цифри номера, щоб підписи не налазили; ближче — повний номер і швидкість.
        const zoomClass = () =>
          box.current?.classList.toggle("gps-far", map.current!.getZoom() < 9);
        map.current.on("zoomend", zoomClass);
        zoomClass();
      }
      const pts = data?.points ?? [];
      const first = !fitted.current;
      const seen = new Set<number>();
      for (const p of pts) {
        seen.add(p.id);
        const html = `<div class="gps-pin ${p.moving ? "is-moving" : ""} ${first ? "gps-pop" : ""}" style="--d:${Math.min(600, pts.indexOf(p) * 40)}ms"><span class="gps-arrow" style="transform:rotate(${p.angle ?? 0}deg)"></span><span class="gps-label gps-full">${p.title.replace(/</g, "")}${p.moving && p.speed ? ` · ${Math.round(p.speed)}` : ""}</span><span class="gps-label gps-short">${(p.title.match(/\d{4}/)?.[0] ?? p.title.slice(0, 6)).replace(/</g, "")}</span></div>`;
        const icon = L.divIcon({ className: "gps-smooth", iconSize: [0, 0], html });
        const old = markers.current.get(p.id);
        // Фура не перемальовується, а плавно їде на нове місце.
        if (old) {
          const el = old.getElement();
          if (el) el.innerHTML = html.replace(" gps-pop", "");
          old.setLatLng([p.lat, p.lng]);
        }
        else
          markers.current.set(
            p.id,
            L.marker([p.lat, p.lng], { icon })
              .on("click", () => setActive(p.id))
              .addTo(layer.current!),
          );
      }
      for (const [id, m] of markers.current)
        if (!seen.has(id)) {
          m.remove();
          markers.current.delete(id);
        }
      if (pts.length && !fitted.current) {
        map.current.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])), {
          padding: [40, 40],
          maxZoom: 9,
        });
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

  const pts = [...(data?.points ?? [])].sort(
    (a, b) =>
      Number(b.moving) - Number(a.moving) || a.title.localeCompare(b.title),
  );
  const sel = pts.find((p) => p.id === active);
  const alarmAt = (p: GpsPoint) => areas.find((a) => inArea(p.lat, p.lng, a));
  const selAlarm = sel ? alarmAt(sel) : undefined;
  const toggleAlarms = () => alarmPref.set(!showAlarms);
  const alarmLabel = (a: AlarmArea) =>
    `${ALARM_TYPES[a.alerts[0].type].label} · ${a.name}`;

  const moving = pts.filter((p) => p.moving).length;
  const fuelTotal = pts.reduce((a, p) => a + (p.fuel ?? 0), 0);
  const inAlarm = pts.filter((p) => alarmAt(p)).length;
  const lowPower = pts.filter((p) => p.power != null && p.power < 24.5).length;
  const kpi = (
    label: string,
    value: React.ReactNode,
    hint: string,
    dark = false,
  ) => (
    <div className={`${dark ? "tile-dark" : "tile"} lift p-4 sm:p-5`}>
      <div
        className={`text-xs font-medium ${dark ? "text-[#a1a1aa]" : "text-zinc-500"}`}
      >
        {label}
      </div>
      <div className="num mt-3 text-3xl sm:text-4xl">{value}</div>
      <div
        className={`mt-1 text-xs ${dark ? "text-[#a1a1aa]" : "text-zinc-500"}`}
      >
        {hint}
      </div>
    </div>
  );
  const fuelMax = Math.max(1, ...pts.map((p) => p.fuelCap ?? p.fuel ?? 0));
  const byFuel = [...pts]
    .filter((p) => p.fuel != null)
    .sort((a, b) => (b.fuel ?? 0) - (a.fuel ?? 0));

  return (
    <div className="space-y-4">
      {data == null && <Skeleton />}
      {data?.ok && pts.length > 0 && (
        <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpi(
            "В русі",
            <>
              <CountUp value={moving} />
              <span className="text-lg text-[#71717a]"> з {pts.length}</span>
            </>,
            `${pts.length - moving} стоять`,
            true,
          )}
          {kpi(
            "Пального в баках",
            <>
              <CountUp value={Math.round(fuelTotal)} />
              <span className="text-lg text-zinc-400"> л</span>
            </>,
            `у середньому ${fmt(fuelTotal / Math.max(1, byFuel.length))} л на фуру`,
          )}
          {kpi(
            "У зоні тривоги",
            <CountUp value={inAlarm} />,
            inAlarm ? "фур зараз під тривогою" : "усі фури поза тривогами",
          )}
          {kpi(
            "Слабкий акумулятор",
            <CountUp value={lowPower} />,
            lowPower ? "напруга нижче 24,5 В" : "живлення в нормі",
          )}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100">
          <div ref={box} className="h-[55vh] min-h-72 w-full lg:h-[70vh]" />
          <button
            onClick={toggleAlarms}
            className={`absolute top-12 right-3 z-[500] rounded-full px-3 py-1 text-xs shadow ${showAlarms ? "bg-rose-600 text-white" : "bg-white/90 text-zinc-600"}`}
          >
            Тривоги{data?.alarms ? `: ${areas.length}` : ""}
          </button>
          <div className="pointer-events-none absolute top-3 right-3 z-[500] rounded-full bg-white/90 px-3 py-1 text-xs text-zinc-600 shadow">
            {data == null ? (
              "Завантажую…"
            ) : data.ok ? (
              <span className="flex items-center gap-1.5">
                <span className={`size-1.5 rounded-full ${fromCache ? "animate-pulse bg-amber-500" : "live-dot bg-emerald-500"}`} />
                {data.demo ? "Демо · " : ""}
                {fromCache ? "оновлюю… " : "оновлено "}
                {new Date(data.at!).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}
              </span>
            ) : (
              "Помилка"
            )}
          </div>
          {failed && (
            <div className="pop absolute inset-x-3 bottom-3 z-[500] rounded-xl bg-rose-50 p-3 text-sm text-rose-800 shadow">
              {fromCache ? `Показую останні збережені дані. ${failed}` : failed}
            </div>
          )}
          {sel && (
            <div key={sel.id} className="pop absolute inset-x-3 bottom-3 z-[500] max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:right-auto sm:w-96">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-semibold">{sel.title}</div>
                  <div className="text-sm text-zinc-500">
                    {sel.driver ?? "водій не вказаний"}
                  </div>
                </div>
                <button
                  onClick={() => setActive(null)}
                  className="btn-ghost px-2 py-0.5 text-xs"
                >
                  ✕
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                <span
                  className={`rounded-full px-2 py-0.5 ${sel.moving ? "bg-emerald-100 text-emerald-800" : "bg-zinc-100 text-zinc-700"}`}
                >
                  {state(sel)}
                </span>
                {sel.ignition != null && (
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-700">
                    запалювання {sel.ignition ? "увімк." : "вимк."}
                  </span>
                )}
                {selAlarm && (
                  <span className="rounded-full bg-rose-600 px-2 py-0.5 text-white">
                    ⚠ {alarmLabel(selAlarm)}
                  </span>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                <div>
                  <dt className="text-xs text-zinc-500">Пальне</dt>
                  <dd className="font-medium">
                    {sel.fuel == null
                      ? "—"
                      : `${fmt(sel.fuel)} л${sel.fuelCap ? ` з ${fmt(sel.fuelCap)}` : ""}`}
                  </dd>
                  {sel.fuel != null && sel.fuelCap ? (
                    <div className="mt-1 h-1.5 rounded-full bg-zinc-100">
                      <div
                        className={`h-full rounded-full ${sel.fuel / sel.fuelCap < 0.2 ? "bg-rose-500" : sel.fuel / sel.fuelCap < 0.5 ? "bg-amber-500" : "bg-emerald-500"}`}
                        style={{
                          width: `${Math.min(100, (sel.fuel / sel.fuelCap) * 100)}%`,
                        }}
                      />
                    </div>
                  ) : null}
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Живлення</dt>
                  <dd className={`font-medium ${powerTone(sel.power)}`}>
                    {sel.power == null ? "—" : `${fmt(sel.power, 1)} В`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Пробіг</dt>
                  <dd className="font-medium">
                    {sel.odometer == null ? "—" : `${fmt(sel.odometer)} км`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-zinc-500">Оберти</dt>
                  <dd className="font-medium">
                    {sel.rpm == null ? "—" : fmt(sel.rpm)}
                  </dd>
                </div>
              </dl>
              {sel.updated && (
                <div className="mt-2 text-xs text-zinc-500">
                  Дані від трекера: {sel.updated}
                </div>
              )}
              <DayReport id={sel.id} onRoute={setRoute} />
              <div className="mt-3 flex gap-2 text-sm">
                <a
                  className="btn-ghost"
                  href={`https://www.google.com/maps?q=${sel.lat},${sel.lng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Google Maps ↗
                </a>
                {sel.vehicleId && (
                  <Link className="btn-ghost" href={`/fleet/${sel.vehicleId}`}>
                    Картка фури
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
        <ul className="stagger space-y-1.5 lg:max-h-[70vh] lg:overflow-y-auto">
          {data == null &&
            Array.from({ length: 7 }, (_, i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl bg-white px-3 py-3 ring-1 ring-zinc-200">
                <span className="skel size-2.5 rounded-full" />
                <span className="flex-1 space-y-1.5">
                  <span className="skel block h-3 w-28 rounded-full" />
                  <span className="skel block h-2.5 w-16 rounded-full" />
                </span>
                <span className="skel h-3 w-12 rounded-full" />
              </li>
            ))}
          {data?.ok && pts.length === 0 && (
            <li className="rounded-xl bg-white p-4 text-sm text-zinc-500 ring-1 ring-zinc-200">
              FreeTrack не повернув жодної машини.
            </li>
          )}
          {pts.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => focus(p)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ring-1 transition ${active === p.id ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white ring-zinc-200 hover:ring-zinc-300"}`}
              >
                <span
                  className={`size-2.5 shrink-0 rounded-full ${p.moving ? "bg-emerald-500" : "bg-zinc-400"}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.title}</span>
                  <span
                    className={`block truncate text-xs ${active === p.id ? "text-white/70" : "text-zinc-500"}`}
                  >
                    {alarmAt(p) ? (
                      <span
                        className={
                          active === p.id
                            ? "text-rose-300"
                            : "font-medium text-rose-600"
                        }
                      >
                        ⚠ тривога ·{" "}
                      </span>
                    ) : null}
                    {p.source === "wialon" ? "Wialon · " : ""}{p.driver ?? "—"}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-right text-xs ${active === p.id ? "text-white/80" : "text-zinc-500"}`}
                >
                  <span className="block">
                    {p.moving
                      ? `${p.speed ? Math.round(p.speed) : "—"} км/г`
                      : `стоїть${p.stopSec ? ` ${dur(p.stopSec)}` : ""}`}
                  </span>
                  <span className="block">
                    {p.fuel != null && `⛽ ${fmt(p.fuel)} л`}
                    {p.fuel != null && p.power != null && " · "}
                    {p.power != null && (
                      <span
                        className={active === p.id ? "" : powerTone(p.power)}
                      >
                        {fmt(p.power, 1)} В
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {byFuel.length > 1 && (
        <section className="tile p-4 sm:p-5">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">Пальне по фурах</h2>
            <span className="text-xs text-zinc-500">
              літрів зараз · червоним — менше 20% бака
            </span>
          </div>
          <div className="flex h-48 items-end gap-2 sm:gap-3">
            {byFuel.map((p) => {
              const share = p.fuelCap ? (p.fuel ?? 0) / p.fuelCap : null;
              const low = share != null && share < 0.2;
              return (
                <button
                  key={p.id}
                  onClick={() => focus(p)}
                  title={`${p.title}: ${fmt(p.fuel)} л`}
                  className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
                >
                  <span className="num text-[11px] text-zinc-500 sm:text-xs">
                    {fmt(p.fuel)}
                  </span>
                  <span
                    className={`bar-grow w-full max-w-12 rounded-xl transition-[height,background-color,opacity] duration-700 group-hover:opacity-80 ${low ? "bg-rose-500" : active === p.id ? "bg-zinc-900" : "bg-zinc-300"}`}
                    style={{
                      height: `${Math.max(4, ((p.fuel ?? 0) / fuelMax) * 100)}%`,
                      animationDelay: `${byFuel.indexOf(p) * 35}ms`,
                    }}
                  />
                  <span className="text-[11px] font-medium text-zinc-600">
                    {p.title.match(/\d{4}/)?.[0] ?? p.title.slice(0, 5)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
