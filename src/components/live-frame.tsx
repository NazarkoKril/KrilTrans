"use client";

import Link from "next/link";
import { useState } from "react";
import { NAV } from "@/components/nav";

/** Чужий сайт на весь екран + плаваюча панель програми: меню, сховати, відкрити окремо, вийти. */
export function LiveFrame({ name, url }: { name: string; url: string }) {
  const [hidden, setHidden] = useState(false);
  const [menu, setMenu] = useState(false);
  const [key, setKey] = useState(0);

  return (
    <div className="fixed inset-0 bg-zinc-900">
      <iframe
        key={key}
        src={url}
        title={name}
        className="size-full border-0 bg-white"
        allow="geolocation; fullscreen; clipboard-write"
        referrerPolicy="no-referrer-when-downgrade"
      />

      {hidden ? (
        <button
          onClick={() => setHidden(false)}
          title="Показати панель KrilTrans"
          className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-2 z-50 flex size-9 items-center justify-center rounded-full bg-zinc-900/80 text-white shadow-lg backdrop-blur"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
      ) : (
        <div className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-900/85 p-1 text-sm text-white shadow-xl backdrop-blur">
          <Link href="/gps" className="whitespace-nowrap rounded-full px-3 py-1.5 font-medium hover:bg-white/15">
            ← Вийти
          </Link>
          <button onClick={() => setMenu(true)} className="rounded-full px-3 py-1.5 font-medium hover:bg-white/15">Меню</button>
          <button onClick={() => setKey((k) => k + 1)} title="Оновити" className="rounded-full px-2.5 py-1.5 hover:bg-white/15">↻</button>
          <a href={url} target="_blank" rel="noreferrer" title="Відкрити окремо" className="rounded-full px-2.5 py-1.5 hover:bg-white/15">↗</a>
          <button onClick={() => setHidden(true)} title="Сховати панель" className="rounded-full px-3 py-1.5 font-medium hover:bg-white/15">Сховати</button>
        </div>
      )}

      {menu && (
        <div className="fixed inset-0 z-[60] flex items-end bg-black/40 sm:items-center sm:justify-center" onClick={() => setMenu(false)}>
          <nav
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:w-96 sm:rounded-3xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-semibold">KrilTrans</span>
              <button onClick={() => setMenu(false)} className="btn-ghost py-1 text-xs">Закрити</button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="flex flex-col items-center gap-1 rounded-2xl bg-zinc-100 px-1 py-2.5 text-[12px] font-medium text-zinc-700">
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={n.icon} /></svg>
                  {n.label}
                </Link>
              ))}
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
