import Link from "next/link";
import { BottomNav, MobileExtraNav, SideNav } from "@/components/nav";
import { logout, setDirection } from "@/lib/actions";
import { loadAll } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { direction, directions, mode, user } = await loadAll();
  const options = [{ id: "all", name: "Усі", color: "#71717a" }, ...directions];

  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[232px_1fr]">
      <aside className="hidden border-r border-zinc-200 bg-white p-4 lg:flex lg:flex-col">
        <Link href="/" className="mb-6 flex items-center gap-2 px-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="size-8" />
          <span className="text-lg font-semibold tracking-tight">KrilTrans</span>
        </Link>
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
        <header className="sticky top-0 z-10 space-y-2 border-b border-zinc-200 bg-zinc-50/90 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-2 lg:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="" className="size-7" />
              <span className="hidden font-semibold sm:inline">KrilTrans</span>
            </Link>
            <form action={setDirection} className="flex shrink-0 rounded-xl bg-zinc-200/70 p-1 text-xs sm:text-sm">
              {options.map((o) => (
                <button
                  key={o.id}
                  name="direction"
                  value={o.id}
                  className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 font-medium transition sm:px-3 ${
                    direction === o.id ? "bg-white shadow-sm" : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <span className="size-2 rounded-full" style={{ background: o.color }} />
                  {o.name}
                </button>
              ))}
            </form>
          </div>
          <MobileExtraNav />
        </header>
        <main className="mx-auto max-w-6xl px-4 pt-5 pb-28 lg:px-8 lg:pb-10">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
