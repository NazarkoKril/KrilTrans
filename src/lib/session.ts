import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { DirectionFilter } from "./types";
import { createSupabaseServerClient, supabaseConfigured } from "./store";

const DIRECTION_COOKIE = "kt_direction";

export async function getDirection(): Promise<DirectionFilter> {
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
  if (!supabaseConfigured()) return { email: null }; // демо-режим
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  return { email: data.user.email ?? null };
}
