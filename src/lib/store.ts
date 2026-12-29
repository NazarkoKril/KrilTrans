import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildDemoData } from "./demo-data";
import { botContext } from "./bot/context";
import type {
  Act,
  AppAdmin,
  ActLineRow,
  CalendarEvent,
  Direction,
  DocumentRecord,
  Driver,
  Expense,
  ChangeLog,
  Handover,
  Income,
  InboxMail,
  KmRate,
  KmReport,
  Owner,
  Part,
  PartnerUser,
  PayTemplate,
  SavedTable,
  LedgerEntry,
  MonthClose,
  Payslip,
  Tire,
  TireEvent,
  TireRequest,
  TgLink,
  TgNotice,
  TgSession,
  Trip,
  Vehicle,
  VehicleProblem,
} from "./types";

export interface Tables {
  directions: Direction;
  vehicles: Vehicle;
  drivers: Driver;
  documents: DocumentRecord;
  expenses: Expense;
  km_rates: KmRate;
  income: Income;
  acts: Act;
  act_lines: ActLineRow;
  inbox: InboxMail;
  handovers: Handover;
  change_log: ChangeLog;
  calendar_events: CalendarEvent;
  reminder_log: { document_id: string; stage: number };
  vehicle_direction_history: Record<string, unknown>;
  driver_ledger: LedgerEntry;
  payslips: Payslip;
  month_closes: MonthClose;
  tires: Tire;
  tire_events: TireEvent;
  trips: Trip;
  problems: VehicleProblem;
  km_reports: KmReport;
  parts: Part;
  pay_templates: PayTemplate;
  tire_requests: TireRequest;
  owners: Owner;
  partner_users: PartnerUser;
  app_admins: AppAdmin;
  tg_links: TgLink;
  tg_sessions: TgSession;
  tg_notices: TgNotice;
  saved_tables: SavedTable;
}
export type TableName = keyof Tables;

/**
 * Один простий інтерфейс до даних. Автопарк маленький (15–20 машин),
 * тому таблиці читаються цілком, а фільтрування робиться в коді.
 */
export interface Store {
  mode: "demo" | "supabase";
  all<T extends TableName>(table: T): Promise<Tables[T][]>;
  insert<T extends TableName>(table: T, row: Partial<Tables[T]>): Promise<Tables[T]>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;
  uploadFile(path: string, file: File): Promise<string | null>;
  fileUrl(path: string): Promise<string | null>;
  /** Віддати машину іншому власнику (між кабінетами разом з її записами). */
  moveVehicle(m: VehicleMove): Promise<void>;
}

export interface VehicleMove {
  vehicle: string;
  owner: string | null;
  trailer: boolean;
  drivers: boolean;
  history: boolean;
}

export const supabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

// ---------- демо-режим: дані в пам'яті сервера ----------

type DemoDb = { [K in TableName]: Tables[K][] };
const globalForDemo = globalThis as unknown as {
  __kriltransDemo?: DemoDb;
  __kriltransFiles?: Map<string, { type: string; bytes: Uint8Array }>;
};

/** Демо-режим тримає завантажені файли в пам'яті, щоб фото й чеки було видно до перезапуску. */
function demoFiles() {
  globalForDemo.__kriltransFiles ??= new Map();
  return globalForDemo.__kriltransFiles;
}

export function demoFile(path: string) {
  return demoFiles().get(path) ?? null;
}

function demoDb(): DemoDb {
  if (!globalForDemo.__kriltransDemo) {
    const db = buildDemoData() as unknown as DemoDb;
    globalForDemo.__kriltransDemo = db;
    for (const t of Object.keys(db) as TableName[]) if (!["vehicles", "drivers", "acts", "owners", "partner_users", "app_admins"].includes(t)) for (const r of db[t]) if (t !== "act_lines") demoOrg(db, t, r);
    for (const r of db.acts) demoOrg(db, "acts", r);
    for (const r of db.act_lines) demoOrg(db, "act_lines", r);
  }
  return globalForDemo.__kriltransDemo;
}

/** Сховище в пам'яті: демо-режим або пісочниця бота (копія демо-даних). */
function memoryStore(db: () => DemoDb): Store {
  return {
  mode: "demo",
  async all(table) {
    return ((db()[table] ?? []) as Tables[typeof table][]).map((r) => ({ ...r }));
  },
  async insert(table, row) {
    const full = { id: crypto.randomUUID(), ...row } as Tables[typeof table];
    demoOrg(db(), table, full);
    ((db()[table] ??= [] as never) as unknown[]).push(full);
    return full;
  },
  async update(table, id, patch) {
    const rows = (db()[table] ?? []) as unknown as { id: string }[];
    const row = rows.find((r) => r.id === id);
    if (row) Object.assign(row, patch);
    if (row && table === "vehicles") demoOrg(db(), table, row);
  },
  async remove(table, id) {
    const rows = (db()[table] ?? []) as unknown as { id: string }[];
    const i = rows.findIndex((r) => r.id === id);
    if (i >= 0) rows.splice(i, 1);
  },
  async uploadFile(path, file) {
    if (file.size > 8 * 1024 * 1024) return null; // великі файли в демо не тримаємо
    demoFiles().set(path, { type: file.type || "application/octet-stream", bytes: new Uint8Array(await file.arrayBuffer()) });
    return path;
  },
  async fileUrl() {
    return null;
  },
  async moveVehicle(m) {
    demoMove(db(), m);
  },
  };
}

type Rec = Record<string, unknown>;

/** Демо повторює правило бази: запис належить кабінету машини чи водія. */
function demoOrg(db: DemoDb, table: TableName, row: unknown) {
  const r = row as Rec;
  const v = db.vehicles.find((x) => x.id === (r.vehicle_id ?? r.trailer_id));
  const d = db.drivers.find((x) => x.id === r.driver_id);
  if (table === "vehicles") r.org_id = db.owners.find((o) => o.id === r.owner_id && o.kind === "partner")?.id ?? MAIN_ORG;
  else if (table === "change_log") r.org_id = orgOf([...db.vehicles, ...db.drivers].find((x) => x.id === r.entity_id) ?? r);
  else if (table === "act_lines") r.org_id = orgOf(db.acts.find((a) => a.id === r.act_id) ?? r);
  else {
    const own = ["driver_ledger", "payslips", "km_reports", "tg_links"].includes(table) ? d ?? v : v ?? d;
    if (own) r.org_id = orgOf(own);
  }
}

/** Демо-версія функції бази move_vehicle(). */
function demoMove(db: DemoDb, m: VehicleMove) {
  const v = db.vehicles.find((x) => x.id === m.vehicle);
  if (!v) return;
  const org = db.owners.find((o) => o.id === m.owner && o.kind === "partner")?.id ?? MAIN_ORG;
  const units = [v.id, ...(m.trailer && v.trailer_id ? [v.trailer_id] : [])];
  const crew = m.drivers ? [v.current_driver_id, v.second_driver_id].filter(Boolean) : [];
  const same = org === orgOf(v);
  for (const u of db.vehicles.filter((x) => units.includes(x.id))) Object.assign(u, { owner_id: m.owner, org_id: org, gps_ok: true });
  if (same) return;
  if (!m.trailer) v.trailer_id = null;
  if (!m.drivers) Object.assign(v, { current_driver_id: null, second_driver_id: null });
  for (const o of db.vehicles.filter((x) => !units.includes(x.id) && x.trailer_id && units.includes(x.trailer_id))) o.trailer_id = null;
  for (const d of db.drivers.filter((x) => crew.includes(x.id))) Object.assign(d, { org_id: org, pay_template_id: null, km_rate: null, pay_deduction: null });
  const move = (t: TableName, ok: (r: Rec) => boolean) => (db[t] as unknown as Rec[] | undefined)?.filter(ok).forEach((r) => (r.org_id = org));
  const mine = (r: Rec) => units.includes(r.vehicle_id as string);
  move("documents", (r) => mine(r) || crew.includes(r.driver_id as string));
  move("tires", mine);
  move("problems", (r) => mine(r) && r.status === "open");
  if (!m.history) return;
  for (const t of ["expenses", "income", "acts", "trips", "tire_events", "problems", "handovers", "calendar_events", "tire_requests"] as const) move(t, mine);
  for (const t of ["driver_ledger", "payslips", "km_reports"] as const) move(t, (r) => crew.includes(r.driver_id as string));
  const acts = db.acts.filter((a) => units.includes(a.vehicle_id ?? "")).map((a) => a.id);
  move("act_lines", (r) => acts.includes(r.act_id as string));
}

const demoStore = memoryStore(demoDb);

/** Пісочниця: окрема копія демо-даних, щоб приклади розмов з ботом нічого не міняли. */
export function sandboxStore(): Store {
  const copy = structuredClone(demoDb());
  return memoryStore(() => copy);
}

// ---------- кабінети: наша фірма і партнери ----------

export const MAIN_ORG = "main";
export const orgOf = (row: unknown) => (row as { org_id?: string | null }).org_id ?? MAIN_ORG;

/** Спільні таблиці без кабінету: доступ до них визначає роль, а не org_id. */
const NO_ORG = new Set<TableName>(["directions", "tg_sessions", "owners", "partner_users", "app_admins"]);

/** Чого з кабінету партнера ми не беремо, навіть коли ведемо його фури: його склад, пошта, закриття місяця. */
const OWN_ONLY = new Set<TableName>(["inbox", "parts", "month_closes"]);
const WHOLE = new Set<TableName>(["vehicles", "drivers", "acts", "act_lines", "pay_templates", "tg_notices"]);
const LINKS = ["vehicle_id", "trailer_id", "driver_id", "act_id", "document_id"];

/** Запис партнера, що стосується його фури чи водія (а не загальні витрати його фірми). */
function aboutTruck(table: TableName, row: unknown) {
  if (OWN_ONLY.has(table)) return false;
  if (WHOLE.has(table)) return true;
  const r = row as Rec;
  if (table === "change_log") return r.entity !== "month";
  return LINKS.some((k) => r[k]);
}

/** Чиї записи бачить кабінет: фури (scope), GPS, гроші в підсумках, зарплата. Свій — завжди перший. */
export type Scopes = { scope: string[]; gps: string[]; money: string[]; pay: string[] };

/** Нашій фірмі — ще й партнери, за галочками власника. Партнерові — лише його кабінет. */
export async function scopesOf(base: Store, org: string): Promise<Scopes> {
  if (org !== MAIN_ORG) return { scope: [org], gps: [org], money: [org], pay: [org] };
  const shown = (await base.all("owners").catch(() => [])).filter((o) => o.kind === "partner" && o.shared !== false);
  const pick = (ok: (o: Owner) => boolean) => [MAIN_ORG, ...shown.filter(ok).map((o) => o.id)];
  return { scope: pick(() => true), gps: pick((o) => o.share_gps !== false), money: pick((o) => o.share_money === true), pay: pick((o) => o.share_pay === true) };
}
export const scopeOf = async (base: Store, org: string) => (await scopesOf(base, org)).scope;

/**
 * Сховище одного кабінету (або кількох: перший — свій, решта — фури, які ведемо): читає лише його записи, нові записує йому ж.
 * Для партнера це другий замок: перший — правила RLS у самій базі.
 */
export function orgStore(base: Store, orgs: string | string[], guard = false): Store {
  const list = Array.isArray(orgs) ? orgs : [orgs];
  const org = list[0];
  const inScope = (table: TableName, r: unknown) => {
    const o = orgOf(r);
    return o === org || (list.includes(o) && aboutTruck(table, r));
  };
  /** Сервісний ключ (бот) обходить RLS, тому перевіряємо самі, що запис із цього кабінету. */
  const check = async (table: TableName, id: string) => {
    if (!guard || NO_ORG.has(table)) return;
    const row = (await base.all(table)).find((r) => (r as { id?: string }).id === id);
    if (row && !inScope(table, row)) throw new Error(`${table}: чужий запис`);
  };
  return {
    ...base,
    async update(table, id, patch) {
      await check(table, id);
      return base.update(table, id, patch);
    },
    async remove(table, id) {
      await check(table, id);
      return base.remove(table, id);
    },
    async all(table) {
      const rows = await base.all(table);
      return NO_ORG.has(table) ? rows : rows.filter((r) => inScope(table, r));
    },
    insert(table, row) {
      if (NO_ORG.has(table) || org === MAIN_ORG) return base.insert(table, row);
      return base.insert(table, { ...row, org_id: org, ...(table === "vehicles" ? { owner_id: org } : {}) } as typeof row);
    },
  };
}

// ---------- Supabase ----------

/** Старі підписи в базі («Марян (батько)», «Картка батька») показуємо по імені. Записів інших власників не чіпаємо. */
function byName<T>(table: TableName, rows: T[]): T[] {
  return rows.map((r) => {
    const x = r as { id?: string; name?: string | null; wallet?: string | null; org_id?: string };
    if (table === "owners" && x.id === "marian" && x.name) return { ...r, name: x.name.replace(/\s*\(батько\)/i, "") };
    if (table === "app_admins" && x.name) return { ...r, name: adminName(x.name) };
    if (x.wallet && (x.org_id ?? MAIN_ORG) === MAIN_ORG && /батька/i.test(x.wallet)) return { ...r, wallet: x.wallet.replace(/батька/i, "Маряна") };
    return r;
  });
}
export const adminName = (name: string) => (/^(тато|батько)$/i.test(name.trim()) ? "Марян" : name);

function supabaseStore(client: SupabaseClient): Store {
  return {
    mode: "supabase",
    async all(table) {
      const { data, error } = await client.from(table).select("*");
      if (error) throw new Error(`${table}: ${error.message}`);
      return byName(table, data as Tables[typeof table][]);
    },
    async insert(table, row) {
      const { data, error } = await client.from(table).insert(row as never).select().single();
      if (error) throw new Error(`${table}: ${error.message}`);
      return data as Tables[typeof table];
    },
    async update(table, id, patch) {
      const { error } = await client.from(table).update(patch as never).eq("id", id);
      if (error) throw new Error(`${table}: ${error.message}`);
    },
    async remove(table, id) {
      const { error } = await client.from(table).delete().eq("id", id);
      if (error) throw new Error(`${table}: ${error.message}`);
    },
    async uploadFile(path, file) {
      const { error } = await client.storage.from("documents").upload(path, file, { upsert: false });
      if (error) throw new Error(`upload: ${error.message}`);
      return path;
    },
    async fileUrl(path) {
      const { data } = await client.storage.from("documents").createSignedUrl(path, 60 * 10);
      return data?.signedUrl ?? null;
    },
    async moveVehicle(m) {
      const { error } = await client.rpc("move_vehicle", { p_vehicle: m.vehicle, p_owner: m.owner, p_trailer: m.trailer, p_drivers: m.drivers, p_history: m.history });
      if (error) throw new Error(`move_vehicle: ${error.message}`);
    },
  };
}

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // виклик із серверного компонента: сесію оновить proxy.ts
          }
        },
      },
    },
  );
}

/** Адмін увімкнув «показати демо» (кука kt-demo): бачить вигадані дані, справжня база не чіпається. */
export async function demoView(): Promise<boolean> {
  if (!supabaseConfigured()) return false;
  try {
    const { cookies } = await import("next/headers");
    return (await cookies()).get("kt-demo")?.value === "1";
  } catch {
    return false; // поза запитом (нагадування, бот)
  }
}

/** Сховище без поділу на кабінети. Лише щоб визначити, хто увійшов; для даних — getStore(). */
export async function baseStore(): Promise<Store> {
  const bot = botContext();
  if (bot?.store) return bot.store as Store;
  if (bot) {
    if (supabaseConfigured() && !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Для бота потрібен SUPABASE_SERVICE_ROLE_KEY");
    return getServiceStore();
  }
  if (!supabaseConfigured() || (await demoView())) return demoStore;
  return supabaseStore(await createSupabaseServerClient());
}

/**
 * Сховище для поточного користувача (або демо, якщо Supabase не налаштовано).
 * Партнер і водії — лише свій кабінет. Адмін нашої фірми — наша фірма й партнери,
 * чиї фури ведемо як свої, а коли він відкрив кабінет партнера — лише той кабінет.
 */
export async function getStore(): Promise<Store> {
  const base = await baseStore();
  const bot = botContext();
  if (bot) return bot.actor ? orgStore(base, bot.actor.role === "admin" ? await scopeOf(base, bot.actor.org) : bot.actor.org, true) : base;
  const { getRole } = await import("./session");
  const me = await getRole();
  return orgStore(base, me.role === "admin" ? me.scope : me.org);
}

/** Строго один кабінет, і для нашої фірми теж: зарплата, закриття місяця, склад, сповіщення. */
export async function getOrgStore(): Promise<Store> {
  const bot = botContext();
  if (bot) return bot.actor ? orgStore(await baseStore(), bot.actor.org, true) : getStore();
  const { getRole } = await import("./session");
  return orgStore(await baseStore(), (await getRole()).org);
}

/**
 * Знайти фуру за номером, який назвав водій. База йому чужих машин не показує, тому питає програма
 * і повертає лише саму фуру для запиту адміну, а не її дані водієві.
 */
export async function findTruckForDriver(digits: string) {
  const { getRole } = await import("./session");
  const service = !botContext() && supabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY && !(await demoView());
  const store = service ? orgStore(getServiceStore(), (await getRole()).org) : await getStore();
  return (await store.all("vehicles")).filter((v) => v.kind === "truck" && v.plate.replace(/\D/g, "").includes(digits));
}

/** Сховище з сервісним ключем для фонових задач (нагадування). Обходить RLS. */
export function getServiceStore(): Store {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return demoStore;
  return supabaseStore(createClient(url, key, { auth: { persistSession: false } }));
}
