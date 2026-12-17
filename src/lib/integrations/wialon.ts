import "server-only";
import type { FtUnit } from "./freetrack";

/**
 * Wialon (hosting.wialon.com): офіційний Remote API.
 * Потрібен токен доступу у налаштуваннях Vercel: WIALON_TOKEN
 * (створюється в Wialon: ім'я користувача → «Налаштування» → «Токени» або через вхід на hosting.wialon.com/login.html).
 * WIALON_HOST — лише якщо Wialon у вас не на hosting.wialon.com (наприклад, Wialon Local).
 */
const HOST = () => (process.env.WIALON_HOST || "https://hst-api.wialon.com").replace(/\/+$/, "");

export const wialonConfigured = () => Boolean(process.env.WIALON_TOKEN);

/** Зсув для id машин Wialon, щоб не перетиналися з FreeTrack. */
export const WIALON_ID_BASE = 1_000_000_000;

type Sensor = { id: number; n: string; t: string; m?: string; p?: string };
type Unit = {
  id: number;
  nm: string;
  pos?: { t: number; y?: number; x?: number; s?: number; c?: number; sc?: number } | null;
  lmsg?: { t?: number; p?: Record<string, number | string> } | null;
  sens?: Record<string, Sensor>;
  cnm?: number;
  cneh?: number;
};

async function call<T>(svc: string, params: unknown, sid?: string): Promise<T> {
  const body = new URLSearchParams({ params: JSON.stringify(params), ...(sid ? { sid } : {}) });
  const res = await fetch(`${HOST()}/wialon/ajax.html?svc=${svc}`, { method: "POST", body, cache: "no-store" });
  const json = (await res.json()) as T & { error?: number; reason?: string };
  if (json && typeof json === "object" && !Array.isArray(json) && json.error) {
    throw new Error(json.error === 4 || json.error === 1 || json.error === 8 ? "Wialon: токен недійсний або прострочений" : `Wialon: помилка ${json.error}${json.reason ? ` (${json.reason})` : ""}`);
  }
  return json;
}

const g = globalThis as unknown as { __ktWl?: { sid: string; at: number }; __ktWlUnits?: { at: number; units: FtUnit[] } };

async function session() {
  if (g.__ktWl && Date.now() - g.__ktWl.at < 4 * 60_000) return g.__ktWl.sid;
  const r = await call<{ eid: string }>("token/login", { token: process.env.WIALON_TOKEN, fl: 1 });
  g.__ktWl = { sid: r.eid, at: Date.now() };
  return r.eid;
}

const when = (t?: number) =>
  t ? new Date(t * 1000).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "") : null;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v !== -348201.3876;

/** Останні позиції всіх машин з Wialon (кеш 15 с). */
export async function wialonUnits(): Promise<FtUnit[]> {
  if (g.__ktWlUnits && Date.now() - g.__ktWlUnits.at < 15_000) return g.__ktWlUnits.units;
  let sid = await session();
  // 1 — основне, 1024 — остання позиція й повідомлення, 4096 — датчики, 8192 — лічильники (пробіг, мотогодини).
  const search = () =>
    call<{ items: Unit[] }>("core/search_items", { spec: { itemsType: "avl_unit", propName: "sys_name", propValueMask: "*", sortType: "sys_name" }, force: 1, flags: 1 | 1024 | 4096 | 8192, from: 0, to: 0 }, sid);
  let found: { items: Unit[] };
  try {
    found = await search();
  } catch {
    g.__ktWl = undefined;
    sid = await session();
    found = await search();
  }
  const items = (found.items ?? []).filter((u) => u.pos && isNum(u.pos.y) && isNum(u.pos.x));

  // Значення датчиків (пальне, напруга, запалювання) рахує сам Wialon за налаштуваннями машини.
  const values = items.length
    ? await call<Record<string, number>[]>(
        "core/batch",
        { params: items.map((u) => ({ svc: "unit/calc_last_message", params: { unitId: u.id, sensors: [], flags: 1 } })), flags: 0 },
        sid,
      ).catch(() => [] as Record<string, number>[])
    : [];

  const units = items.map((u, i) => {
    const sens = Object.values(u.sens ?? {});
    const val = values[i] && typeof values[i] === "object" && !("error" in values[i]) ? values[i] : {};
    const of = (test: (s: Sensor) => boolean) => sens.filter(test).map((s) => val[String(s.id)]).filter(isNum);
    const fuel = of((s) => /fuel level/i.test(s.t));
    const volt = of((s) => /voltage/i.test(s.t) && !/батар|battery|акб трек/i.test(s.n));
    const ign = of((s) => /engine operation|ignition/i.test(s.t));
    const p = u.lmsg?.p ?? {};
    const pos = u.pos!;
    const speed = isNum(pos.s) ? pos.s : null;
    const moving = (speed ?? 0) > 3;
    return {
      id: WIALON_ID_BASE + u.id,
      name: u.nm,
      lat: pos.y!,
      lng: pos.x!,
      angle: isNum(pos.c) ? pos.c : null,
      moving,
      speed,
      ignition: ign.length ? ign[0] > 0 : null,
      updated: when(pos.t),
      motion: moving ? 3 : 1,
      stopSec: null,
      fuel: fuel.length ? Math.round(fuel.reduce((a, b) => a + b, 0) * 10) / 10 : null,
      fuelCap: null,
      power: volt.length ? Math.round(volt[0] * 10) / 10 : isNum(p.pwr_ext) ? Math.round(p.pwr_ext * 10) / 10 : null,
      battery: isNum(p.pwr_int) ? p.pwr_int : null,
      odometer: isNum(u.cnm) ? u.cnm : null,
      rpm: null,
      satellites: isNum(pos.sc) ? pos.sc : null,
      source: "wialon" as const,
    } satisfies FtUnit;
  });
  g.__ktWlUnits = { at: Date.now(), units };
  return units;
}
