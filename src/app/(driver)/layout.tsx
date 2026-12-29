import { Wordmark } from "@/components/brand";
import { ViewTransition } from "react";
import { previewAsDriver, logout } from "@/lib/actions";
import { supabaseConfigured } from "@/lib/store";
import { cookies } from "next/headers";
import { ThemeToggle } from "@/components/theme-toggle";

export const dynamic = "force-dynamic";

/** Окремий простий вигляд для водія: лише його кабінет, без меню адміна. */
export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const demo = !supabaseConfigured();
  const theme = (await cookies()).get("kt_theme")?.value ?? "system";
  return (
    <div className="min-h-screen">
      {demo && (
        <form action={previewAsDriver} className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
          Демо: ви бачите програму очима водія. <button className="font-semibold underline">Повернутися в адмінку</button>
        </form>
      )}
      <header className="flex items-center justify-between border-b border-zinc-200/70 px-4 py-3">
        <span className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-8 rounded-xl" />
          <Wordmark className="h-5 w-auto" />
        </span>
        <span className="flex items-center gap-2">
          <ThemeToggle initial={theme} />
          {!demo && (
            <form action={logout}><button className="text-xs text-zinc-500 underline">Вийти</button></form>
          )}
        </span>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-5 pb-16"><ViewTransition name="page" enter="page-in" exit="page-out" default="page-swap"><div>{children}</div></ViewTransition></main>
    </div>
  );
}
