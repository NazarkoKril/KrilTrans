import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const TABLES = [
  "directions", "vehicles", "drivers", "documents", "expenses", "km_rates", "income", "acts", "act_lines",
  "inbox", "handovers", "change_log", "calendar_events", "reminder_log", "vehicle_direction_history",
  "driver_ledger", "payslips", "month_closes", "tires", "tire_events", "trips", "problems", "km_reports",
  "parts", "tire_requests", "tg_links", "tg_sessions", "tg_notices", "app_admins",
  "pay_templates", "owners", "partner_users", "access_logins",
];

/**
 * Перевірка налаштування: чи задані змінні й чи є всі таблиці.
 * Не показує ні ключів, ні даних — лише «ok» або текст помилки.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: !!url,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: !!anon,
    SUPABASE_SERVICE_ROLE_KEY: !!service,
    APP_URL: process.env.APP_URL ?? null,
    CRON_SECRET: !!process.env.CRON_SECRET,
    TELEGRAM_BOT_TOKEN: !!process.env.TELEGRAM_BOT_TOKEN,
  };
  if (!url || !service) return NextResponse.json({ env, tables: "немає ключа для перевірки" });
  const db = createClient(url, service, { auth: { persistSession: false } });
  const tables: Record<string, string> = {};
  await Promise.all(
    TABLES.map(async (t) => {
      // Не head: на відсутню таблицю такий запит мовчки відповідає без помилки.
      const { error } = await db.from(t).select("*").limit(1);
      tables[t] = error ? `помилка: ${error.message || error.code}` : "ok";
    }),
  );
  const { count: admins } = await db.from("app_admins").select("*", { count: "exact", head: true });
  return NextResponse.json({ env, admins: admins ?? null, tables });
}
