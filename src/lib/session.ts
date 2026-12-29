import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { DirectionFilter } from "./types";
import { activeDriver } from "./domain";
import { createSupabaseServerClient, supabaseConfigured, type Scopes } from "./store";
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

/**
 * org — кабінет, з яким людина зараз працює ("main" — наша фірма, інакше id партнера).
 * main — адмін нашої фірми; head — головний, лише він керує доступами.
 */
export type Role =
  | { role: "admin"; email: string | null; name: string | null; org: string; main: boolean; head: boolean } & Scopes
  | { role: "driver"; email: string | null; driverId: string; org: string };

const AS_DRIVER_COOKIE = "kt_as_driver";
const ORG_COOKIE = "kt_org";

/**
 * Хто увійшов: адмін нашої фірми (app_admins), партнер (partner_users) або
 * водій (його пошта в картці водія). Чужий акаунт нічого не бачить.
 * У демо можна подивитися програму очима водія (перемикач у кабінеті).
 */
export async function getRole(): Promise<Role> {
  const bot = botContext()?.actor;
  if (bot?.role === "driver") return { role: "driver", email: bot.email ?? bot.name, driverId: bot.driverId, org: bot.org };
  if (bot) {
    const { baseStore, scopesOf } = await import("./store");
    return { role: "admin", email: bot.email ?? bot.name, name: bot.name, org: bot.org, ...(await scopesOf(await baseStore(), bot.org)), main: bot.org === "main", head: false };
  }
  return currentRole();
}

const currentRole = cache(async (): Promise<Role> => {
  const user = await requireUser();
  const { adminName, baseStore, demoView, orgOf, scopesOf } = await import("./store");
  const store = await baseStore();
  const email = user.email?.toLowerCase();
  const c = await cookies();
  // Адмін нашої фірми може відкрити кабінет партнера, щоб бачити програму його очима.
  const opened = async () => {
    const want = c.get(ORG_COOKIE)?.value;
    const org = !want || want === "main" ? "main" : (await store.all("owners").catch(() => [])).find((o) => o.id === want && o.kind === "partner")?.id ?? "main";
    return { org, ...(await scopesOf(store, org)) };
  };
  if (!supabaseConfigured()) {
    const as = c.get(AS_DRIVER_COOKIE)?.value;
    const d = as ? activeDriver(await store.all("drivers"), await store.all("vehicles"), as) : undefined;
    return d ? { role: "driver", email: null, driverId: d.id, org: orgOf(d) } : { role: "admin", email: null, name: "Назар", ...(await opened()), main: true, head: true };
  }
  if (!email) redirect("/login?denied=1");
  // Ролі беремо зі справжньої бази, навіть коли увімкнено демо. Усе питаємо одночасно — один обмін з базою.
  const db = await createSupabaseServerClient();
  const [admins, partners, drivers, active] = await Promise.all([
    db.from("app_admins").select("*").ilike("email", likeExact(email)).limit(1),
    db.from("partner_users").select("*").ilike("email", likeExact(email)).limit(1),
    db.from("drivers").select("*").ilike("email", likeExact(email)).limit(1),
    // Наш водій на фурі партнера працює з карткою в кабінеті партнера: яка картка зараз діє, каже база.
    db.rpc("my_driver_id"),
  ]);
  const demo = await demoView();
  const a = admins.data?.[0] as { name?: string | null; is_head?: boolean } | undefined;
  if (a) return { role: "admin", email: user.email, name: a.name ? adminName(a.name) : null, ...(await opened()), main: true, head: Boolean(a.is_head) };
  const p = partners.data?.[0] as { name: string; owner_id: string } | undefined;
  if (p) return { role: "admin", email: user.email, name: p.name, ...(await scopesOf(store, demo ? "main" : p.owner_id)), org: demo ? "main" : p.owner_id, main: false, head: false };
  const d = drivers.data?.[0] as { id: string; org_id?: string } | undefined;
  if (d && active.data && active.data !== d.id) {
    const { data: card } = await db.from("drivers").select("id, org_id").eq("id", active.data).maybeSingle();
    if (card) return { role: "driver", email: user.email, driverId: card.id, org: orgOf(card) };
  }
  if (d) return { role: "driver", email: user.email, driverId: d.id, org: orgOf(d) };
  redirect("/login?denied=1");
});

/** Пошта для точного пошуку без огляду на великі літери: «_» і «%» — звичайні символи. */
const likeExact = (s: string) => s.replace(/[\\%_]/g, "\\$&");

/** Дії й сторінки адміна. Водія відправляє в його кабінет. */
export async function requireAdmin() {
  const r = await getRole();
  if (r.role !== "admin") redirect("/me");
  return r;
}

/** Лише адміни нашої фірми: власники фур, бот, доступи. Партнера повертає на головну. */
export async function requireMain() {
  const r = await requireAdmin();
  if (!r.main) redirect("/");
  return r;
}

/** Лише головний адмін: додати чи забрати доступ. */
export async function requireHead() {
  const r = await requireMain();
  if (!r.head) redirect("/profile");
  return r;
}

/** Відкрити кабінет партнера ("main" — повернутися до своєї фірми). */
export async function saveOrg(org: string) {
  const c = await cookies();
  if (org === "main") c.delete(ORG_COOKIE);
  else c.set(ORG_COOKIE, org, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 12 });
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
