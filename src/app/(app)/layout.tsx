import { SlidePill } from "@/components/slide-pill";
import { Wordmark } from "@/components/brand";
import { ViewTransition } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getRole } from "@/lib/session";
import { BottomNav, MobileExtraNav, TopNav } from "@/components/nav";
import { setDirection } from "@/lib/actions";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette, PaletteButton, type PaletteItem } from "@/components/command-palette";
import { vehicleName } from "@/lib/domain";
import { buildAlerts } from "@/lib/alerts";
import { loadAll } from "@/lib/data";
import { demoView } from "@/lib/store";
import { OpenCabinet } from "@/components/owners";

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
  const me = await getRole();
  if (me.role === "driver") redirect("/me");
  const data = await loadAll();
  const { direction, directions, mode, user } = data;
  const urgent = buildAlerts(data).filter((a) => a.level !== "info").length;
  const theme = (await cookies()).get("kt_theme")?.value ?? "system";
  const options = [{ id: "all", name: "Усі", color: "#71717a" }, ...directions];

  const themeButton = <ThemeToggle initial={theme} />;
  const demoOn = await demoView();
  const cabinet = me.main && me.org !== "main" ? data.owners.find((o) => o.id === me.org) : undefined;
  const paletteItems: PaletteItem[] = [
    { label: "Конструктор таблиць", sub: "Excel і PDF: зібрати свою таблицю", href: "/report", kind: "page" as const, keys: "excel pdf звіт друк таблиця експорт" },
    { label: "Профіль", sub: me.main ? "чиї фури, доступи" : "мій вхід", href: "/profile", kind: "page" as const, keys: "профіль власники доступи" },
    demoOn
      ? { label: "Вийти з демо", sub: "повернутись до справжніх даних", href: "/demo?off=1", kind: "page" as const, keys: "demo демо" }
      : { label: "Показати демо", sub: "вигадані дані, щоб подивитись усі можливості", href: "/demo", kind: "page" as const, keys: "demo демо" },
    ...data.vehicles.map((v) => ({ label: vehicleName(v), sub: v.trailer_id && data.vehicleById.has(v.trailer_id) ? `+ причіп ${vehicleName(data.vehicleById.get(v.trailer_id))}` : [v.make, v.model].filter(Boolean).join(" ") || undefined, href: `/fleet/${v.id}`, kind: "truck" as const, keys: v.plate.replace(/\D/g, "") })),
    ...data.trailers.map((v) => ({ label: vehicleName(v), sub: data.truckByTrailer.has(v.id) ? `за фурою ${vehicleName(data.truckByTrailer.get(v.id))}` : "без фури", href: `/fleet/${v.id}`, kind: "trailer" as const, keys: v.plate.replace(/\D/g, "") })),
    ...data.drivers.map((x) => ({ label: x.full_name, sub: x.phone ?? undefined, href: `/drivers/${x.id}`, kind: "driver" as const, keys: x.phone ?? "" })),
  ];

  const directionSwitch = (
    <form action={setDirection} className="relative flex w-full shrink-0 rounded-full bg-black/[0.06] p-1 text-xs sm:text-sm lg:w-auto">
      <SlidePill id="direction" active={direction} className="rounded-full bg-white shadow-sm" />
      {options.map((o) => (
        <button
          key={o.id}
          data-on={direction === o.id}
          name="direction"
          value={o.id}
          className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 font-medium transition sm:px-3.5 lg:flex-none ${
            direction === o.id ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          <span className="size-2 rounded-full" style={{ background: o.color }} />
          {o.name}
        </button>
      ))}
    </form>
  );
  const iconBtn = "relative flex size-9 items-center justify-center rounded-full text-zinc-500 hover:bg-white hover:text-zinc-900";

  return (
    <div className="min-h-screen" data-cabinet={`${me.org}:${me.email ?? ""}${demoOn ? ":demo" : ""}`}>
      {demoOn ? (
        <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
          Демо: дані вигадані, щоб подивитись, як усе працює. Справжня база не змінюється.{" "}
          <a href="/demo?off=1" className="font-semibold underline">Вийти з демо</a>
        </div>
      ) : mode === "demo" && (
        <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
          Демо-режим: дані вигадані, зміни зникнуть після перезапуску. Інструкція з підключення бази — у README.
        </div>
      )}
      <header className="vt-header z-10 space-y-2.5 bg-[color-mix(in_oklab,var(--paper)_82%,transparent)] px-4 py-3 backdrop-blur-xl lg:sticky lg:top-0 lg:space-y-3 lg:px-8 lg:pt-4">
      {cabinet && (
        <div className="flex flex-wrap items-center justify-center mx-auto max-w-7xl gap-x-3 gap-y-1 rounded-2xl bg-sky-100 px-4 py-1.5 text-center text-xs text-sky-900">
          <span>Кабінет партнера: <b>{cabinet.name}</b>. Ви бачите рівно те, що й він.</span>
          <OpenCabinet id="main" back="/profile" label="Повернутися до свого ФОП" />
        </div>
      )}
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <Link href="/" className="order-1" aria-label="KrilTrans — на головну">
            <span className="lg:hidden"><Wordmark className="h-5 w-auto" /></span>
            <span className="hidden lg:block"><Logo /></span>
          </Link>
          <div className="order-3 w-full lg:order-2 lg:w-auto">{directionSwitch}</div>
          <div className="order-2 flex items-center gap-1 lg:order-3">
            <PaletteButton className="hidden w-60 items-center gap-2 rounded-full bg-white px-3.5 py-2 text-left text-sm text-zinc-400 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-black/[0.04] transition hover:text-zinc-600 md:flex">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /></svg>
              <span className="min-w-0 flex-1 truncate whitespace-nowrap">Пошук фури чи водія</span>
              <kbd className="shrink-0 rounded-md bg-zinc-100 px-1.5 text-[11px] text-zinc-500">⌘K</kbd>
            </PaletteButton>
            <PaletteButton className={`${iconBtn} md:hidden`}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /></svg>
            </PaletteButton>
            <Link href="/alerts" title="Сповіщення" className={iconBtn}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" /></svg>
              {urgent > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4.5 rounded-full bg-rose-600 px-1 text-center text-[10px] leading-4.5 font-semibold text-white">{urgent > 99 ? "99+" : urgent}</span>
              )}
            </Link>
            {themeButton}
            <Link href="/profile" title={user.email ? `Профіль (${user.email})` : "Профіль"} aria-label="Профіль" className={iconBtn}>
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0" /></svg>
            </Link>
          </div>
        </div>
        <div className="mx-auto hidden max-w-7xl lg:block">
          <TopNav />
        </div>
        <MobileExtraNav />
      </header>
      <main className="px-4 pt-4 pb-28 lg:px-8 lg:pt-8 lg:pb-12"><div className="mx-auto max-w-7xl"><ViewTransition name="page" enter="page-in" exit="page-out" default="page-swap"><div>{children}</div></ViewTransition></div></main>
      <Link
        href="/quick"
        title="Швидко внести: витрата, пробіг, фото"
        className="vt-fab fixed right-4 bottom-20 z-30 flex size-14 items-center justify-center rounded-full bg-zinc-900 text-3xl leading-none text-white shadow-lg shadow-zinc-900/30 transition active:scale-95 lg:right-8 lg:bottom-8"
      >
        ＋
      </Link>
      <BottomNav />
      <CommandPalette items={paletteItems} />
    </div>
  );
}
