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
};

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

/** Один раз під'єднатися до живого каналу FreeTrack і забрати останні позиції всіх машин. */
async function readSocket(url: string, token: string, companyId: number | null, timeoutMs = 12000) {
  const qs = new URLSearchParams({ token, deviceStrategiesConfigKey: "mainPage" });
  const WS = WebSocket as unknown as new (u: string, o?: unknown) => WebSocket;
  const ws = new WS(`${url}?${qs}`, { headers: { origin: BASE, "user-agent": UA } });
  return await new Promise<{ markers: Record<string, Record<string, unknown>>; rows: Record<string, unknown>[]; info: Record<string, Info> }>((resolve, reject) => {
    const markers: Record<string, Record<string, unknown>> = {};
    const rows: Record<string, unknown>[] = [];
    const info: Record<string, Info> = {};
    const done = (err?: Error) => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* вже закрито */
      }
      if (err && !Object.keys(markers).length) reject(err);
      else resolve({ markers, rows, info });
    };
    const timer = setTimeout(() => done(new Error("FreeTrack: живий канал не відповів")), timeoutMs);
    ws.onopen = () => {
      if (companyId != null) ws.send(JSON.stringify({ clientMessage: "wsInitCompanyEvent", data: companyId }));
    };
    ws.onerror = () => done(new Error("FreeTrack: не вдалося під'єднатися до живого каналу"));
    ws.onmessage = (ev) => {
      let msg: { serverMessage?: string; data?: { markers?: unknown; gridData?: unknown; deviceInfo?: unknown; initCompany?: boolean } };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.serverMessage !== "wsDeviceUpdatedEvent" || !msg.data) return;
      const mk = msg.data.markers;
      if (mk && typeof mk === "object") for (const m of Object.values(mk as Record<string, Record<string, unknown>>)) if (m?.id != null) markers[String(m.id)] = m;
      if (Array.isArray(msg.data.deviceInfo)) for (const it of msg.data.deviceInfo as Info[]) if (it?.id != null) info[String(it.id)] = it;
      if (Array.isArray(msg.data.gridData)) rows.push(...(msg.data.gridData as Record<string, unknown>[]));
      if (msg.data.initCompany || Object.keys(markers).length) setTimeout(() => done(), 600);
    };
  });
}

const g = globalThis as unknown as { __ktFt?: { at: number; units: FtUnit[] } };

/** Останні позиції всіх машин з FreeTrack. Кешується на 15 секунд, щоб не смикати їхній сервер. */
export async function freetrackUnits(): Promise<FtUnit[]> {
  if (g.__ktFt && Date.now() - g.__ktFt.at < 15_000) return g.__ktFt.units;
  const s = await freetrackLogin();
  const html = await (await s.get("/")).text();
  const pd = pageData(html);
  const urls = pd.ws.length ? pd.ws : ["wss://ws2.freetrack.ua/ws", "wss://gps.freetrack.ua/ws"];
  let data: Awaited<ReturnType<typeof readSocket>> | null = null;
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
        updated: inf.dataState?.lastDataTransferDate ?? (pick(r, /^(date|time|lastDate|last_update)$/i) as string | undefined) ?? null,
        motion,
        stopSec: num(mv?.stopDuration),
        fuel: fuel != null && fuel > 0 ? Math.round(fuel * 10) / 10 : null,
        fuelCap: cap > 0 ? cap : null,
        power: num(inf.powerExternal?.value),
        battery: num(inf.batteryVoltage?.value),
        odometer: num(inf.odometer),
        rpm: num(inf.rpm),
        satellites: num(inf.gps?.satellite),
      } satisfies FtUnit;
    })
    .filter((u): u is FtUnit => u !== null);
  g.__ktFt = { at: Date.now(), units };
  return units;
}

/** Цифри номера (3031 з «AA 3031 XB»), щоб зіставити машину FreeTrack з нашою фурою. */
export function plateDigits(s: string | null | undefined) {
  return (s ?? "").match(/\d{4}/)?.[0] ?? null;
}
