import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { buildDemoData } from "./demo-data";
import { botContext } from "./bot/context";
import type {
  Act,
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
  Part,
  PayTemplate,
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
  tg_links: TgLink;
  tg_sessions: TgSession;
  tg_notices: TgNotice;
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
  globalForDemo.__kriltransDemo ??= buildDemoData() as unknown as DemoDb;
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
    ((db()[table] ??= [] as never) as unknown[]).push(full);
    return full;
  },
  async update(table, id, patch) {
    const rows = (db()[table] ?? []) as unknown as { id: string }[];
    const row = rows.find((r) => r.id === id);
    if (row) Object.assign(row, patch);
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
  };
}

const demoStore = memoryStore(demoDb);

/** Пісочниця: окрема копія демо-даних, щоб приклади розмов з ботом нічого не міняли. */
export function sandboxStore(): Store {
  const copy = structuredClone(demoDb());
  return memoryStore(() => copy);
}

// ---------- Supabase ----------

function supabaseStore(client: SupabaseClient): Store {
  return {
    mode: "supabase",
    async all(table) {
      const { data, error } = await client.from(table).select("*");
      if (error) throw new Error(`${table}: ${error.message}`);
      return data as Tables[typeof table][];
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

/** Сховище для поточного користувача (або демо, якщо Supabase не налаштовано). */
export async function getStore(): Promise<Store> {
  const bot = botContext();
  if (bot?.store) return bot.store as Store;
  if (bot) {
    if (supabaseConfigured() && !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Для бота потрібен SUPABASE_SERVICE_ROLE_KEY");
    return getServiceStore();
  }
  if (!supabaseConfigured() || (await demoView())) return demoStore;
  return supabaseStore(await createSupabaseServerClient());
}

/** Сховище з сервісним ключем для фонових задач (нагадування). Обходить RLS. */
export function getServiceStore(): Store {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return demoStore;
  return supabaseStore(createClient(url, key, { auth: { persistSession: false } }));
}
