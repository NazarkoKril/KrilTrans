"use client";

import { useRouter } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { useState, useTransition } from "react";
import { PrintButton } from "@/components/print-button";
import { BOOK_KIND, BOOK_KINDS, bookQuery, type BookKind, type BookOptions } from "@/lib/book-options";

/** Що саме піде в технічну книжку. На папері цього блоку немає. */
export function BookControls({ id, initial, today, counts }: { id: string; initial: BookOptions; today: string; counts: Record<BookKind, number> }) {
  const router = useRouter();
  const [o, setO] = useState(initial);
  const [loading, start] = useTransition();
  const set = (p: Partial<BookOptions>) => {
    const next = { ...o, ...p };
    setO(next);
    start(() => router.replace(`/print/book/${id}?${bookQuery(next)}`, { scroll: false }));
  };
  const year = today.slice(0, 4);
  const periods: [string, string | null, string | null][] = [["Увесь час", null, null], [`${year} рік`, `${year}-01-01`, `${year}-12-31`], [`${+year - 1} рік`, `${+year - 1}-01-01`, `${+year - 1}-12-31`]];
  const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm font-medium ${on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400"}`;
  const query = bookQuery(o);
  return (
    <div className="mb-8 grid gap-4 rounded-2xl bg-zinc-100 p-4 text-sm print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        {periods.map(([label, from, to]) => <button key={label} type="button" aria-pressed={o.from === from && o.to === to} onClick={() => set({ from, to })} className={chip(o.from === from && o.to === to)}>{label}</button>)}
        <span className="flex items-center gap-1.5 text-zinc-600">з <input type="date" aria-label="З дати" value={o.from ?? ""} max={o.to ?? undefined} onChange={(e) => set({ from: e.target.value || null })} className="field w-auto py-1.5" /></span>
        <span className="flex items-center gap-1.5 text-zinc-600">до <input type="date" aria-label="До дати" value={o.to ?? ""} min={o.from ?? undefined} onChange={(e) => set({ to: e.target.value || null })} className="field w-auto py-1.5" /></span>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
        {BOOK_KINDS.map((k) => {
          const on = o.kinds.includes(k);
          return (
            <label key={k} className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={on} disabled={on && o.kinds.length === 1} onChange={() => set({ kinds: BOOK_KINDS.filter((x) => (x === k ? !on : o.kinds.includes(x))) })} />
              {k === "problem" ? "Усунені проблеми" : BOOK_KIND[k]} <span className="font-normal text-zinc-500">{counts[k]}</span>
            </label>
          );
        })}
        <label className="flex items-center gap-2 font-medium sm:border-l sm:border-zinc-300 sm:pl-5"><input type="checkbox" checked={o.prices} onChange={(e) => set({ prices: e.target.checked })} /> Показувати ціни</label>
      </div>
      <div className={`flex flex-wrap gap-2 transition-opacity ${loading ? "pointer-events-none opacity-50" : ""}`}>
        <PrintButton />
        <a href={`/export/book/${id}?${query}`} className="btn-ghost"><FileSpreadsheet className="size-4" /> Excel</a>
      </div>
    </div>
  );
}
