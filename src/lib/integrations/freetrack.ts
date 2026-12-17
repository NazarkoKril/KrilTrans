import "server-only";

/**
 * FreeTrack (gps.freetrack.ua) — заходимо як браузер: логін і пароль з налаштувань Vercel
 * (FREETRACK_LOGIN, FREETRACK_PASSWORD), далі читаємо ті самі дані, що й їхній сайт.
 * Пароль ніде не показується і не пишеться в базу.
 */
const BASE = "https://gps.freetrack.ua";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

export const freetrackConfigured = () => Boolean(process.env.FREETRACK_LOGIN && process.env.FREETRACK_PASSWORD);

class Jar {
  private c = new Map<string, string>();
  take(res: Response) {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      if (i > 0) this.c.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  get(name: string) {
    return this.c.get(name);
  }
  header() {
    return [...this.c].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

export type FreetrackSession = { get: (path: string, init?: RequestInit) => Promise<Response> };

/** Увійти й повернути сесію, через яку можна робити запити від імені користувача. */
export async function freetrackLogin(): Promise<FreetrackSession> {
  if (!freetrackConfigured()) throw new Error("Немає FREETRACK_LOGIN / FREETRACK_PASSWORD у налаштуваннях");
  const jar = new Jar();
  const req = async (path: string, init: RequestInit = {}) => {
    let url = path.startsWith("http") ? path : BASE + path;
    let res: Response;
    let opts: RequestInit = init;
    for (let hop = 0; ; hop++) {
      const xsrf = jar.get("XSRF-TOKEN");
      res = await fetch(url, {
        ...opts,
        redirect: "manual",
        headers: {
          "user-agent": UA,
          accept: "text/html,application/json,*/*",
          cookie: jar.header(),
          ...(xsrf ? { "x-xsrf-token": decodeURIComponent(xsrf) } : {}),
          referer: BASE + "/",
          ...(opts.headers ?? {}),
        },
        cache: "no-store",
      });
      jar.take(res);
      const loc = res.headers.get("location");
      if (!loc || res.status < 300 || res.status >= 400 || hop > 5) break;
      url = new URL(loc, url).toString();
      opts = {};
    }
    return res;
  };

  const page = await (await req("/login")).text();
  const token = page.match(/name="_token"\s+value="([^"]+)"/)?.[1] ?? page.match(/name="csrf-token"\s+content="([^"]+)"/)?.[1];
  if (!token) throw new Error("FreeTrack: не знайшов форму входу");
  const body = new URLSearchParams({ _token: token, login: process.env.FREETRACK_LOGIN!, UPassword: process.env.FREETRACK_PASSWORD!, remember: "on" });
  const after = await req("/login", { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } });
  const html = await after.text();
  if (/name="UPassword"/.test(html)) throw new Error("FreeTrack: невірний логін або пароль");
  return { get: req };
}

// ---------- живі координати ----------

export type FtUnit = {
  id: number;
  name: string;
  lat: number;
  lng: number;
  /** Курс у градусах (0 — північ). */
  angle: number | null;
  moving: boolean;
  speed: number | null;
  ignition: boolean | null;
  /** Коли FreeTrack востаннє отримав дані (як рядок від FreeTrack). */
  updated: string | null;
  /** 0 — коротка зупинка, 1 — стоянка, 2–4 — їде, 5 — їде з перевищенням. */
  motion: number | null;
  /** Скільки секунд стоїть (якщо стоїть). */
  stopSec: number | null;
  /** Пальне зараз, л (сума баків). */
  fuel: number | null;
  /** Об'єм баків, л (якщо задано у FreeTrack). */
  fuelCap: number | null;
  /** Живлення від акумулятора фури, В. */
  power: number | null;
  /** Внутрішня батарея трекера, В. */
  battery: number | null;
  odometer: number | null;
  rpm: number | null;
  satellites: number | null;
  /** Звідки дані: FreeTrack чи Wialon. */
  source?: "freetrack" | "wialon";
};

/** Час від FreeTrack (unix-секунди або рядок) → «17.12 15:02» за Києвом. */
function when(v: unknown): string | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 1e9) {
    const d = new Date(n < 1e12 ? n * 1000 : n);
    return d.toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
  }
  return String(v);
}

const num = (v: unknown) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const pick = (row: Record<string, unknown> | undefined, re: RegExp) => {
  if (!row) return undefined;
  const k = Object.keys(row).find((x) => re.test(x));
  return k ? row[k] : undefined;
};

/** Дані сторінки FreeTrack (вбудовані в HTML): токен живого каналу й поточна компанія. */
type PageData = { token: string; companyId: number | null; ws: string[]; volumes: Record<string, Record<string, number>> };

function pageData(html: string): PageData {
  let volumes: PageData["volumes"] = {};
  let found: Omit<PageData, "volumes"> | null = null;
  for (const m of html.matchAll(/\.setData\((\{[\s\S]*?\})\)\s*[;\n<]/g)) {
    try {
      const d = JSON.parse(m[1]);
      if (d.fuelVolumes && typeof d.fuelVolumes === "object") volumes = d.fuelVolumes;
      if (d.userWebSocketToken && !found) {
        const c = d.constants ?? {};
        found = {
          token: String(d.userWebSocketToken),
          companyId: num(d.currentCompanyId ?? d.userCompany),
          ws: [c.WEBSOCKET_SERVER_LINK1, c.WEBSOCKET_SERVER_LINK2].filter(Boolean).map((u: string) => u.replace(/\/+$/, "")),
        };
      }
    } catch {
      /* інший блок */
    }
  }
  if (found) return { ...found, volumes };
  throw new Error("FreeTrack: не знайшов даних сторінки (можливо, змінився сайт)");
}

/** Картка машини, яку FreeTrack шле в живому каналі (deviceInfo). Поля можуть бути відсутні. */
type Info = {
  id?: number | string;
  coordinates?: { lat?: number | string; lng?: number | string };
  speed?: number | string;
  f?: number | string;
  ignition?: number | string;
  dataState?: { state?: number; lastDataTransferDate?: string };
  movingState?: { state?: number | string; speed?: number | string; stopDuration?: number | string };
  powerExternal?: { state?: number; value?: number | string } | null;
  batteryVoltage?: { state?: number; value?: number | string } | null;
  fuel?: { tanks?: { name?: string; value?: number | string }[]; usedFuel?: number | string } | null;
  odometer?: number | string | null;
  rpm?: number | string | null;
  gps?: { satellite?: number | string } | null;
};

/** Повітряна тривога з FreeTrack: область / район / громада і типи загроз. */
export type FtAlarm = {
  oblast: string;
  raion: string | null;
  hromada: string | null;
  alerts: { type: string; level: string }[];
};

type SocketData = {
  markers: Record<string, Record<string, unknown>>;
  rows: Record<string, unknown>[];
  info: Record<string, Info>;
  alarms: FtAlarm[] | null;
};

/** Один раз під'єднатися до живого каналу FreeTrack і забрати останні позиції всіх машин і тривоги. */
async function readSocket(url: string, token: string, companyId: number | null, timeoutMs = 12000) {
  const qs = new URLSearchParams({ token, deviceStrategiesConfigKey: "mainPage" });
  const WS = WebSocket as unknown as new (u: string, o?: unknown) => WebSocket;
  const ws = new WS(`${url}?${qs}`, { headers: { origin: BASE, "user-agent": UA } });
  return await new Promise<SocketData>((resolve, reject) => {
    const d: SocketData = { markers: {}, rows: [], info: {}, alarms: null };
    let finished = false;
    let grace: ReturnType<typeof setTimeout> | null = null;
    const done = (err?: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (grace) clearTimeout(grace);
      try {
        ws.close();
      } catch {
        /* вже закрито */
      }
      if (err && !Object.keys(d.markers).length) reject(err);
      else resolve(d);
    };
    const timer = setTimeout(() => done(new Error("FreeTrack: живий канал не відповів")), timeoutMs);
    ws.onopen = () => {
      if (companyId != null) ws.send(JSON.stringify({ clientMessage: "wsInitCompanyEvent", data: companyId }));
    };
    ws.onerror = () => done(new Error("FreeTrack: не вдалося під'єднатися до живого каналу"));
    ws.onmessage = (ev) => {
      let msg: { serverMessage?: string; data?: unknown };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.serverMessage === "airAlarmsUpdated" && Array.isArray(msg.data)) {
        d.alarms = (msg.data as Record<string, unknown>[])
          .filter((a) => a?.oblast)
          .map((a) => ({
            oblast: String(a.oblast),
            raion: a.raion ? String(a.raion) : null,
            hromada: a.hromada ? String(a.hromada) : null,
            alerts: (Array.isArray(a.alerts) ? (a.alerts as Record<string, unknown>[]) : []).map((x) => ({ type: String(x?.type ?? "").toUpperCase(), level: String(x?.level ?? "") })),
          }));
        if (Object.keys(d.markers).length) done();
        return;
      }
      if (msg.serverMessage !== "wsDeviceUpdatedEvent" || !msg.data) return;
      const data = msg.data as { markers?: unknown; gridData?: unknown; deviceInfo?: unknown; initCompany?: boolean };
      const mk = data.markers;
      if (mk && typeof mk === "object") for (const m of Object.values(mk as Record<string, Record<string, unknown>>)) if (m?.id != null) d.markers[String(m.id)] = m;
      if (Array.isArray(data.deviceInfo)) for (const it of data.deviceInfo as Info[]) if (it?.id != null) d.info[String(it.id)] = it;
      if (Array.isArray(data.gridData)) d.rows.push(...(data.gridData as Record<string, unknown>[]));
      // Машини прийшли; тривоги можуть прийти трохи пізніше — чекаємо ще до 2,5 с.
      if ((data.initCompany || Object.keys(d.markers).length) && !grace) grace = setTimeout(() => done(), d.alarms ? 600 : 2500);
    };
  });
}

const g = globalThis as unknown as { __ktFt?: { at: number; units: FtUnit[]; alarms: FtAlarm[] | null }; __ktFtP?: Promise<unknown> | null; __ktDay?: Map<string, { at: number; day: FtDay }> };

/** Останні позиції всіх машин з FreeTrack. */
export async function freetrackUnits(): Promise<FtUnit[]> {
  return (await freetrackSnapshot()).units;
}

/**
 * Швидка відповідь: якщо є дані не старші 10 хвилин — віддаємо їх одразу,
 * а свіжі тягнемо у фоні (refresh треба дочекатися через after()).
 */
export async function freetrackSnapshotFast(): Promise<{ snap: { at: number; units: FtUnit[]; alarms: FtAlarm[] | null }; refresh: Promise<unknown> | null }> {
  const c = g.__ktFt;
  if (c && Date.now() - c.at < 15_000) return { snap: c, refresh: null };
  if (c && Date.now() - c.at < 600_000) {
    g.__ktFtP ??= freetrackSnapshot()
      .catch(() => null)
      .finally(() => (g.__ktFtP = null));
    return { snap: c, refresh: g.__ktFtP };
  }
  await freetrackSnapshot();
  return { snap: g.__ktFt!, refresh: null };
}

/** Машини й тривоги з FreeTrack. Кешується на 15 секунд, щоб не смикати їхній сервер. */
export async function freetrackSnapshot(): Promise<{ units: FtUnit[]; alarms: FtAlarm[] | null }> {
  if (g.__ktFt && Date.now() - g.__ktFt.at < 15_000) return g.__ktFt;
  const s = await freetrackLogin();
  const html = await (await s.get("/")).text();
  const pd = pageData(html);
  const urls = pd.ws.length ? pd.ws : ["wss://ws2.freetrack.ua/ws", "wss://gps.freetrack.ua/ws"];
  let data: SocketData | null = null;
  let lastErr: unknown;
  for (const u of urls) {
    try {
      data = await readSocket(u, pd.token, pd.companyId);
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!data) throw lastErr instanceof Error ? lastErr : new Error("FreeTrack: немає даних");
  const rowById = new Map(data.rows.map((r) => [String(r.id ?? r.ID ?? ""), r]));
  const ids = new Set([...Object.keys(data.markers), ...Object.keys(data.info)]);
  const units: FtUnit[] = [...ids]
    .map((id) => {
      const m = data.markers[id] ?? {};
      const r = rowById.get(id);
      const inf = data.info[id] ?? {};
      const lat = num(m.lat ?? inf.coordinates?.lat);
      const lng = num(m.lng ?? inf.coordinates?.lng);
      if (lat == null || lng == null) return null;
      const mvRow = pick(r, /^mv$/i);
      const mv = inf.movingState ?? (mvRow && typeof mvRow === "object" ? (mvRow as Info["movingState"]) : undefined);
      const motion = num(mv?.state);
      const ig = inf.ignition ?? pick(r, /^(ig|ignition)$/i);
      const tanks = inf.fuel?.tanks ?? [];
      const fuel = tanks.length ? tanks.reduce((a, t) => a + (num(t.value) ?? 0), 0) : num(inf.fuel?.usedFuel);
      const vol = pd.volumes[id] ?? {};
      const cap = tanks.reduce((a, t) => a + (num(vol[t.name ?? ""]) ?? 0), 0);
      const speed = num(inf.speed ?? mv?.speed ?? pick(r, /^(sp|speed|spd)$/i) ?? m.speed);
      return {
        id: Number(id),
        name: String(m.name ?? pick(r, /^name$/i) ?? id),
        lat,
        lng,
        angle: num(m.ang ?? inf.f),
        moving: motion != null ? motion >= 2 : Boolean(m.move ?? mvRow),
        speed,
        ignition: ig == null || ig === "" ? null : Boolean(Number(ig)),
        updated: when(inf.dataState?.lastDataTransferDate ?? pick(r, /^(date|time|lastDate|last_update)$/i)),
        motion,
        stopSec: num(mv?.stopDuration),
        fuel: fuel != null && fuel > 0 ? Math.round(fuel * 10) / 10 : null,
        fuelCap: cap > 0 ? cap : null,
        power: num(inf.powerExternal?.value),
        battery: num(inf.batteryVoltage?.value),
        odometer: num(inf.odometer),
        rpm: num(inf.rpm),
        satellites: num(inf.gps?.satellite),
        source: "freetrack" as const,
      } as FtUnit;
    })
    .filter((u): u is FtUnit => u !== null);
  g.__ktFt = { at: Date.now(), units, alarms: data.alarms };
  return g.__ktFt;
}

/** Цифри номера (3031 з «AA 3031 XB»), щоб зіставити машину FreeTrack з нашою фурою. */
export function plateDigits(s: string | null | undefined) {
  return (s ?? "").match(/\d{4}/)?.[0] ?? null;
}

// ---------- звіт за день (як «Звіти» у FreeTrack: стоянки + пальне) ----------

export type FtDay = {
  date: string;
  /** Пари «назва — значення» так, як їх показує FreeTrack. */
  raw: [string, string][];
  /** Коли нічого не розпізнали: стислий вигляд відповіді FreeTrack, щоб полагодити розбір. */
  debug?: string;
  distance: string | null;
  moving: string | null;
  parking: string | null;
  stops: string | null;
  totalTime: string | null;
  fuelStart: string | null;
  refueled: string | null;
  drained: string | null;
  fuelEnd: string | null;
  used: string | null;
  consumption: string | null;
  /** Маршрут за день: [широта, довгота, час unix-мс]. Не більше ~600 точок. */
  route?: [number, number, number][];
  /** Стоянки: де, коли почалась і скільки тривала (с). */
  parkings?: { lat: number; lng: number; at: number; sec: number | null }[];
  /** Заправки й зливи на маршруті. */
  fuelEvents?: { lat: number; lng: number; at: number; kind: "refuel" | "drain"; liters: number | null }[];
};

type DayKey = Exclude<keyof FtDay, "raw" | "debug" | "date" | "route" | "parkings" | "fuelEvents">;
const DAY_FIELDS: [DayKey, RegExp][] = [
  ["distance", /^(відстань|distance|расстояние|пробіг|пробег)/i],
  ["moving", /^(рухався|в русі|moving|движение|двигался)/i],
  ["parking", /^(стояв|стоянк|parking|стоял|stopped)/i],
  ["stops", /(кількість зупинок|number of stops|количество остановок)/i],
  ["totalTime", /^(загальний час|total time|общее время)/i],
  ["fuelStart", /(на початку|at (the )?(start|beginning)|в начале)/i],
  ["refueled", /^(заправлено|refuel|заправлен)/i],
  ["drained", /^(злито|drain|слито)/i],
  ["fuelEnd", /(в кінці|at (the )?end|в конце)/i],
  ["used", /^(використано|used|израсходовано|использовано|витрачено)/i],
  ["consumption", /^(витрати|витрата|consumption|расход)/i],
];

const decode = (t: string) =>
  t
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)));

/** Розбити HTML на шматки тексту (кожен тег — межа). */
function chunks(html: string) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .split(/<[^>]+>/)
    .map((t) => decode(t).replace(/\s+/g, " ").trim())
    .filter((t) => t && t !== "+");
}

/** Пари «назва — значення» зі звіту: після назви беремо наступний шматок, у якому є цифра. */
export function parseReportHtml(html: string): [string, string][] {
  const c = chunks(html);
  const out: [string, string][] = [];
  for (let i = 0; i < c.length; i++) {
    const label = c[i].replace(/[:\s+]+$/, "");
    if (/\d/.test(label) || label.length > 40 || !DAY_FIELDS.some(([, re]) => re.test(label))) continue;
    const vals: string[] = [];
    for (let j = i + 1; j < Math.min(c.length, i + 5); j++) {
      if (DAY_FIELDS.some(([, re]) => re.test(c[j])) && !/\d/.test(c[j])) break;
      if (/\d/.test(c[j])) {
        vals.push(c[j]);
        // «Витрати» мають два значення (л/100 км і л/год).
        if (!/\(l\/|л\//i.test(c[j]) || vals.length > 1) break;
      }
    }
    if (vals.length) out.push([label, vals.join(" ")]);
  }
  return out;
}

function htmlStrings(x: unknown, depth = 0): string[] {
  if (depth > 14 || x == null) return [];
  if (typeof x === "string") return /<[a-z][^>]*>/i.test(x) && x.length > 80 ? [x] : [];
  if (Array.isArray(x)) return x.flatMap((v) => htmlStrings(v, depth + 1));
  if (typeof x === "object") return Object.entries(x as Record<string, unknown>).flatMap(([k, v]) => (k === "chartData" ? [] : htmlStrings(v, depth + 1)));
  return [];
}

/** Стислий опис структури відповіді (ключі й початки рядків) — лише для адміна, щоб полагодити розбір. */
function shape(x: unknown, depth = 0): string {
  if (depth > 5) return "…";
  if (x == null) return "null";
  if (typeof x === "string") return JSON.stringify(x.length > 120 ? x.slice(0, 120) + "…" : x);
  if (typeof x !== "object") return String(x);
  if (Array.isArray(x)) return `[${x.length}: ${x.slice(0, 2).map((v) => shape(v, depth + 1)).join(", ")}]`;
  return `{${Object.entries(x as Record<string, unknown>)
    .slice(0, 15)
    .map(([k, v]) => `${k}: ${k === "chartData" ? "…" : shape(v, depth + 1)}`)
    .join(", ")}}`;
}

function findKey(x: unknown, key: string, depth = 0): unknown {
  if (depth > 8 || !x || typeof x !== "object") return undefined;
  if (!Array.isArray(x) && key in (x as Record<string, unknown>)) return (x as Record<string, unknown>)[key];
  for (const v of Object.values(x as Record<string, unknown>)) {
    if (v && typeof v === "object") {
      const r = findKey(v, key, depth + 1);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

/** Маршрут, стоянки й заправки зі звіту FreeTrack (gridData: b — час, d — широта, c — довгота). */
export function routeFromReport(json: unknown): Pick<FtDay, "route" | "parkings" | "fuelEvents"> {
  const grid = findKey(json, "gridData");
  const rows = (Array.isArray(grid) ? grid : grid && typeof grid === "object" ? Object.values(grid) : []) as Record<string, unknown>[];
  const all = rows
    .map((r) => [Number(r?.d), Number(r?.c), Number(r?.b)] as [number, number, number])
    .filter(([la, ln]) => Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) > 0.1 && Math.abs(ln) > 0.1);
  if (!all.length) return {};
  const step = Math.max(1, Math.ceil(all.length / 600));
  const route = all.filter((_, i) => i % step === 0 || i === all.length - 1);
  const near = (t: number) => {
    let best = all[0];
    for (const p of all) if (Math.abs(p[2] - t) < Math.abs(best[2] - t)) best = p;
    return best;
  };
  const list = (v: unknown) => (Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : []) as Record<string, unknown>[];
  const parkings = list(findKey(json, "parking"))
    .filter((p) => p?.start != null)
    .map((p) => {
      const at = Number(p.start) * 1000;
      const pt = near(at);
      const end = Number(p.end ?? p.finish);
      return { lat: pt[0], lng: pt[1], at, sec: Number.isFinite(end) && end > 0 ? end - Number(p.start) : Number.isFinite(Number(p.duration)) ? Number(p.duration) : null };
    });
  const vi = findKey(json, "visualInfo") as Record<string, unknown> | undefined;
  const ev = (kind: "refuel" | "drain") =>
    list(vi?.[kind])
      .filter((p) => p?.start != null)
      .map((p) => {
        const at = Number(p.start) * 1000;
        const pt = near(at);
        const l = Number(p.value ?? p.ammount);
        return { lat: pt[0], lng: pt[1], at, kind, liters: Number.isFinite(l) ? l : null };
      });
  return { route, parkings, fuelEvents: [...ev("refuel"), ...ev("drain")] };
}

/** Межі доби за Києвом у unix-секундах. */
function kyivDay(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 12));
  const kyivNoon = new Date(noonUtc.toLocaleString("en-US", { timeZone: "Europe/Kyiv" }));
  const utcNoon = new Date(noonUtc.toLocaleString("en-US", { timeZone: "UTC" }));
  const offsetMs = kyivNoon.getTime() - utcNoon.getTime();
  const from = Math.floor((Date.UTC(y, m - 1, d) - offsetMs) / 1000);
  return { from, to: from + 86399 };
}

export const kyivToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Kyiv" });

/** Звіт за день по одній машині: пробіг, рух/стоянки, пальне. Сьогоднішній кешується на 3 хв, минулі — на годину. */
/** Налаштування звіту за замовчуванням зі сторінки FreeTrack (reportsTabSettings): як їх шле сам сайт. */
export function reportSettings(html: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const m of html.matchAll(/\.setData\((\{[\s\S]*?\})\)\s*[;\n<]/g)) {
    try {
      const d = JSON.parse(m[1]);
      const st = d.reportsTabSettings;
      if (!st || typeof st !== "object") continue;
      const defs = (st.fuelSettingDefaults ?? {}) as Record<string, unknown>;
      if (defs.timeForChangeState != null) out.timeForChangeState = defs.timeForChangeState;
      for (const f of (st.fuelSettingsFields ?? []) as { name?: string }[]) {
        if (!f?.name || !(f.name in defs)) continue;
        const v = defs[f.name];
        if (typeof v === "boolean") {
          if (v) out[f.name] = "on";
        } else if (v != null) out[f.name] = v;
      }
    } catch {
      /* інший блок */
    }
  }
  return out;
}

/** Якщо FreeTrack відповів «помилка звіту» — текст помилки (або порожній рядок), інакше null. */
export function reportError(json: unknown): string | null {
  let hit: string | null = null;
  const walk = (v: unknown) => {
    if (hit != null || !v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    if (typeof o.method === "string" && /onGraphicalReportError/.test(o.method)) {
      const md = o.methodData;
      const parts = (Array.isArray(md) ? md : md && typeof md === "object" ? Object.values(md) : [md])
        .map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? JSON.stringify(x) : String(x ?? "")))
        .filter(Boolean);
      hit = parts.join(" ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
      return;
    }
    Object.values(o).forEach(walk);
  };
  walk(json);
  return hit;
}

export async function freetrackDay(deviceId: number, date = kyivToday()): Promise<FtDay> {
  const key = `${deviceId}:${date}`;
  g.__ktDay ??= new Map();
  const hit = g.__ktDay.get(key);
  const ttl = date === kyivToday() ? 180_000 : 3_600_000;
  if (hit && Date.now() - hit.at < ttl) return hit.day;

  const s = await freetrackLogin();
  const html = await (await s.get("/")).text();
  const csrf = html.match(/name="csrf-token"\s+content="([^"]+)"/)?.[1] ?? html.match(/content="([^"]+)"\s+name="csrf-token"/)?.[1];
  if (!csrf) throw new Error("FreeTrack: не знайшов токен сторінки");
  const { from, to } = kyivDay(date);
  // Сайт FreeTrack разом із галочками звітів шле налаштування пального (поріг заправки/зливу тощо).
  // Без них звіт падає з onGraphicalReportError — беремо їх так само, зі сторінки.
  const requestData: Record<string, unknown> = { dateFrom: from, dateTo: to, id: deviceId, groupByParking: true, refererURL: "main-page", ...reportSettings(html), "report-info2": "on", "report-info12": "on" };
  const body = new URLSearchParams({ component: "GraphicalReport/Tab", method: "runGraphicalReport", requestData: JSON.stringify(requestData), timeZone: "Europe/Kiev" }); // так шле браузер; старі бази часових поясів не знають «Kyiv»
  const res = await s.get("/backend-dispatcher", {
    method: "POST",
    body,
    headers: { "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-csrf-token": csrf, "x-requested-with": "XMLHttpRequest", accept: "application/json, text/javascript, */*; q=0.01", origin: BASE },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`FreeTrack: звіт не вдався (${res.status}) ${text.slice(0, 200)}`);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`FreeTrack: звіт прийшов не у форматі даних: ${text.slice(0, 200)}`);
  }
  const failed = reportError(json);
  if (failed != null) throw new Error(`FreeTrack не побудував звіт: ${failed || "без пояснення"}`);
  const raw = htmlStrings(json).flatMap(parseReportHtml);
  const day = { date, raw } as FtDay;
  for (const [k] of DAY_FIELDS) day[k] = null;
  for (const [label, value] of raw) {
    const f = DAY_FIELDS.find(([k, re]) => day[k] == null && re.test(label));
    if (f) day[f[0]] = value;
  }
  Object.assign(day, routeFromReport(json));
  if (!raw.length) day.debug = shape(json).slice(0, 3000);
  else g.__ktDay.set(key, { at: Date.now(), day });
  return day;
}
