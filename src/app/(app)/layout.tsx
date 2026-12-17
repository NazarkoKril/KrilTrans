import { Wordmark } from "@/components/brand";
import { ViewTransition } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getRole } from "@/lib/session";
import { BottomNav, MobileExtraNav, SideNav } from "@/components/nav";
import { logout, setDirection } from "@/lib/actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { buildAlerts } from "@/lib/alerts";
import { loadAll } from "@/lib/data";

export const dynamic = "force-dynamic";

function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" className="size-8 rounded-xl shadow-sm" />
      <Wordmark className="h-5 w-auto" />
    </span>
  );
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  if ((await getRole()).role === "driver") redirect("/me");
  const data = await loadAll();
  const { direction, directions, mode, user } = data;
  const urgent = buildAlerts(data).filter((a) => a.level !== "info").length;
  const theme = (await cookies()).get("kt_theme")?.value ?? "system";
  const options = [{ id: "all", name: "Усі", color: "#71717a" }, ...directions];

  const themeButton = <ThemeToggle initial={theme} />;

  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r border-zinc-200 bg-white/70 p-4 backdrop-blur lg:flex lg:flex-col">
        <Link href="/" className="mb-8 px-2 pt-1"><Logo /></Link>
        <SideNav />
        <div className="mt-auto space-y-2 px-2 text-xs text-zinc-500">
          {user.email && <div className="truncate">{user.email}</div>}
          {mode === "supabase" && (
            <form action={logout}>
              <button className="underline">Вийти</button>
            </form>
          )}
        </div>
      </aside>

      <div className="min-w-0">
        {mode === "demo" && (
          <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
            Демо-режим: дані вигадані, зміни зникнуть після перезапуску. Інструкція з підключення бази — у README.
          </div>
        )}
        <header className="z-10 space-y-2.5 lg:sticky lg:top-0 lg:space-y-2 border-b border-zinc-200/70 bg-zinc-50/80 px-4 py-3 backdrop-blur-xl lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/" className="order-1 lg:hidden" aria-label="KrilTrans — на головну">
              <Wordmark className="h-5 w-auto" />
            </Link>
            <form action={setDirection} className="order-3 flex w-full shrink-0 rounded-2xl bg-zinc-200/70 p-1 text-xs sm:text-sm lg:order-2 lg:w-auto">
              {options.map((o) => (
                <button
                  key={o.id}
                  name="direction"
                  value={o.id}
                  className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 lg:flex-none font-medium transition sm:px-3.5 ${
                    direction === o.id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <span className="size-2 rounded-full" style={{ background: o.color }} />
                  {o.name}
                </button>
              ))}
            </form>
            <div className="order-2 flex items-center gap-1 lg:order-3">
              <form action="/search" className="hidden md:block">
                <input name="q" placeholder="Пошук: 3031, прізвище…" className="field w-56 py-1.5 text-sm" />
              </form>
              <Link href="/search" title="Пошук" className="flex size-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 md:hidden">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /></svg>
              </Link>
              <Link href="/alerts" title="Сповіщення" className="relative flex size-9 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" /></svg>
                {urgent > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4.5 rounded-full bg-rose-600 px-1 text-center text-[10px] leading-4.5 font-semibold text-white">{urgent > 99 ? "99+" : urgent}</span>
                )}
              </Link>
              {themeButton}
            </div>
          </div>
          <MobileExtraNav />
        </header>
        <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 lg:px-8 lg:pb-12"><ViewTransition name="page" enter="page-in" exit="page-out" default="page-swap">{children}</ViewTransition></main>
      </div>
      <Link
        href="/quick"
        title="Швидко внести: витрата, пробіг, фото"
        className="fixed right-4 bottom-20 z-30 flex size-14 items-center justify-center rounded-full bg-zinc-900 text-3xl leading-none text-white shadow-lg shadow-zinc-900/30 transition active:scale-95 lg:right-8 lg:bottom-8"
      >
        ＋
      </Link>
      <BottomNav />
    </div>
  );
}
