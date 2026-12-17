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
};

const num = (v: unknown) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const pick = (row: Record<string, unknown> | undefined, re: RegExp) => {
  if (!row) return undefined;
  const k = Object.keys(row).find((x) => re.test(x));
  return k ? row[k] : undefined;
};

/** Дані сторінки FreeTrack (вбудовані в HTML): токен живого каналу й поточна компанія. */
function pageData(html: string): { token: string; companyId: number | null; ws: string[] } {
  for (const m of html.matchAll(/\.setData\((\{[\s\S]*?\})\)\s*[;\n<]/g)) {
    try {
      const d = JSON.parse(m[1]);
      if (d.userWebSocketToken) {
        const c = d.constants ?? {};
        return {
          token: String(d.userWebSocketToken),
          companyId: num(d.currentCompanyId ?? d.userCompany),
          ws: [c.WEBSOCKET_SERVER_LINK1, c.WEBSOCKET_SERVER_LINK2].filter(Boolean).map((u: string) => u.replace(/\/+$/, "")),
        };
      }
    } catch {
      /* інший блок */
    }
  }
  throw new Error("FreeTrack: не знайшов даних сторінки (можливо, змінився сайт)");
}

/** Один раз під'єднатися до живого каналу FreeTrack і забрати останні позиції всіх машин. */
async function readSocket(url: string, token: string, companyId: number | null, timeoutMs = 12000) {
  const qs = new URLSearchParams({ token, deviceStrategiesConfigKey: "mainPage" });
  const WS = WebSocket as unknown as new (u: string, o?: unknown) => WebSocket;
  const ws = new WS(`${url}?${qs}`, { headers: { origin: BASE, "user-agent": UA } });
  return await new Promise<{ markers: Record<string, Record<string, unknown>>; rows: Record<string, unknown>[] }>((resolve, reject) => {
    const markers: Record<string, Record<string, unknown>> = {};
    const rows: Record<string, unknown>[] = [];
    const done = (err?: Error) => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* вже закрито */
      }
      if (err && !Object.keys(markers).length) reject(err);
      else resolve({ markers, rows });
    };
    const timer = setTimeout(() => done(new Error("FreeTrack: живий канал не відповів")), timeoutMs);
    ws.onopen = () => {
      if (companyId != null) ws.send(JSON.stringify({ clientMessage: "wsInitCompanyEvent", data: companyId }));
    };
    ws.onerror = () => done(new Error("FreeTrack: не вдалося під'єднатися до живого каналу"));
    ws.onmessage = (ev) => {
      let msg: { serverMessage?: string; data?: { markers?: unknown; gridData?: unknown; initCompany?: boolean } };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.serverMessage !== "wsDeviceUpdatedEvent" || !msg.data) return;
      const mk = msg.data.markers;
      if (mk && typeof mk === "object") for (const m of Object.values(mk as Record<string, Record<string, unknown>>)) if (m?.id != null) markers[String(m.id)] = m;
      if (Array.isArray(msg.data.gridData)) rows.push(...(msg.data.gridData as Record<string, unknown>[]));
      if (msg.data.initCompany || Object.keys(markers).length) setTimeout(() => done(), 600);
    };
  });
}

const g = globalThis as unknown as { __ktFt?: { at: number; units: FtUnit[] } };

/** Останні позиції всіх машин з FreeTrack. Кешується на 30 секунд, щоб не смикати їхній сервер. */
export async function freetrackUnits(): Promise<FtUnit[]> {
  if (g.__ktFt && Date.now() - g.__ktFt.at < 30_000) return g.__ktFt.units;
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
  const units: FtUnit[] = Object.values(data.markers)
    .map((m) => {
      const r = rowById.get(String(m.id));
      const lat = num(m.lat);
      const lng = num(m.lng);
      if (lat == null || lng == null) return null;
      const ig = pick(r, /^(ig|ignition)$/i);
      return {
        id: Number(m.id),
        name: String(m.name ?? pick(r, /^name$/i) ?? m.id),
        lat,
        lng,
        angle: num(m.ang),
        moving: Boolean(m.move ?? pick(r, /^mv$/i)),
        speed: num(pick(r, /^(sp|speed|spd)$/i) ?? m.speed),
        ignition: ig == null ? null : Boolean(Number(ig)),
        updated: (pick(r, /^(date|time|lastDate|last_update)$/i) as string | undefined) ?? null,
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
