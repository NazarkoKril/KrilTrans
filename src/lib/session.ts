import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { DirectionFilter } from "./types";
import { createSupabaseServerClient, supabaseConfigured } from "./store";
import { botContext } from "./bot/context";

const DIRECTION_COOKIE = "kt_direction";

export async function getDirection(): Promise<DirectionFilter> {
  if (botContext()) return "all";
  const value = (await cookies()).get(DIRECTION_COOKIE)?.value;
  return value === "np" || value === "eu" ? value : "all";
}

export async function saveDirection(value: DirectionFilter) {
  (await cookies()).set(DIRECTION_COOKIE, value, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}

/**
 * Перевірка входу. Викликається в кожній серверній дії, бо дії доступні
 * прямим POST-запитом, а не лише з інтерфейсу.
 */
export async function requireUser(): Promise<{ email: string | null }> {
  const bot = botContext();
  if (bot) {
    if (!bot.actor) redirect("/login");
    return { email: bot.actor.email ?? bot.actor.name };
  }
  return currentUser();
}

/** Один раз на запит: сторінка й макет питають те саме. */
const currentUser = cache(async (): Promise<{ email: string | null }> => {
  if (!supabaseConfigured()) return { email: null }; // демо-режим
  const supabase = await createSupabaseServerClient();
  // Підпис токена перевіряється на місці, без зайвого запиту до Supabase.
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return { email: (data.claims.email as string | undefined) ?? null };
});

export type Role = { role: "admin"; email: string | null } | { role: "driver"; email: string | null; driverId: string };

const AS_DRIVER_COOKIE = "kt_as_driver";

/**
 * Хто увійшов. Водій — той, чия пошта вписана в картці водія; усі інші
 * облікові записи (їх створюєте ви з батьком) — адміни.
 * У демо можна подивитися програму очима водія (перемикач у кабінеті).
 */
export async function getRole(): Promise<Role> {
  const bot = botContext()?.actor;
  if (bot) return bot.role === "driver" ? { role: "driver", email: bot.email ?? bot.name, driverId: bot.driverId } : { role: "admin", email: bot.email ?? bot.name };
  return currentRole();
}

const currentRole = cache(async (): Promise<Role> => {
  const user = await requireUser();
  const { getStore } = await import("./store");
  // Водіїв і список адмінів питаємо одночасно — на один обмін з базою менше.
  const [drivers, admins] = await Promise.all([
    (await getStore()).all("drivers"),
    supabaseConfigured() ? createSupabaseServerClient().then((c) => c.from("app_admins").select("email").limit(1)) : null,
  ]);
  if (!supabaseConfigured()) {
    const as = (await cookies()).get(AS_DRIVER_COOKIE)?.value;
    const d = as ? drivers.find((x) => x.id === as) : undefined;
    return d ? { role: "driver", email: null, driverId: d.id } : { role: "admin", email: null };
  }
  const email = user.email?.toLowerCase();
  const d = email ? drivers.find((x) => x.email?.toLowerCase() === email) : undefined;
  if (d) return { role: "driver", email: user.email, driverId: d.id };
  // Адмін — лише той, чия пошта в списку app_admins (див. міграцію 0008). Чужий акаунт нічого не бачить.
  if (!admins?.data?.length) redirect("/login?denied=1");
  return { role: "admin", email: user.email };
});

/** Дії й сторінки адміна. Водія відправляє в його кабінет. */
export async function requireAdmin() {
  const r = await getRole();
  if (r.role !== "admin") redirect("/me");
  return r;
}

export async function requireDriver() {
  const r = await getRole();
  if (r.role !== "driver") redirect("/");
  return r;
}

export async function setPreviewDriver(id: string | null) {
  const c = await cookies();
  if (id) c.set(AS_DRIVER_COOKIE, id, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 });
  else c.delete(AS_DRIVER_COOKIE);
}
