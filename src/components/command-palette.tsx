"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { NAV, haptic } from "@/components/nav";

export type PaletteItem = { label: string; sub?: string; href: string; kind: "page" | "truck" | "trailer" | "driver"; keys?: string };

const KIND: Record<PaletteItem["kind"], string> = { page: "Розділ", truck: "Фура", trailer: "Причіп", driver: "Водій" };

const norm = (s: string) => s.toLowerCase().replace(/[\s\-–—.]/g, "").replace(/і/g, "i").replace(/[вb]/g, "b").replace(/[сc]/g, "c").replace(/[аa]/g, "a").replace(/[еe]/g, "e").replace(/[кk]/g, "k").replace(/[мm]/g, "m").replace(/[нh]/g, "h").replace(/[оo]/g, "o").replace(/[рp]/g, "p").replace(/[тt]/g, "t").replace(/[хx]/g, "x");

/** Швидкий пошук: ⌘K / Ctrl+K або «/» — фура, причіп, водій чи розділ одним рухом. */
export function CommandPalette({ items }: { items: PaletteItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const all = useMemo<PaletteItem[]>(() => [...NAV.map((n) => ({ label: n.label, href: n.href, kind: "page" as const })), ...items], [items]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.isContentEditable;
      if ((e.key === "k" || e.key === "к") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("kt-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("kt-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => input.current?.focus(), 10);
    return () => clearTimeout(t);
  }, [open]);

  const results = useMemo(() => {
    const n = norm(q.trim());
    if (!n) return all.filter((i) => i.kind === "page").slice(0, 12);
    return all
      .map((i) => {
        const hay = norm(`${i.label} ${i.sub ?? ""} ${i.keys ?? ""}`);
        const at = hay.indexOf(n);
        return { i, score: at < 0 ? -1 : (at === 0 ? 0 : 10) + (i.kind === "page" ? 5 : 0) + at / 100 };
      })
      .filter((r) => r.score >= 0)
      .sort((a, b) => a.score - b.score)
      .slice(0, 12)
      .map((r) => r.i);
  }, [q, all]);

  const close = () => {
    setOpen(false);
    setQ("");
    setSel(0);
  };
  const go = (href: string) => {
    haptic();
    close();
    // /demo — це перемикач на сервері, а не сторінка: потрібне повне перезавантаження.
    if (href.startsWith("/demo")) window.location.assign(href);
    else router.push(href);
  };
  const total = results.length + (q.trim() ? 1 : 0);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = (sel + (e.key === "ArrowDown" ? 1 : -1) + total) % Math.max(1, total);
      setSel(n);
      list.current?.children[n]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = results[sel];
      if (r) go(r.href);
      else if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`);
    }
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center p-3 pt-[12vh] sm:p-6 sm:pt-[14vh]" onKeyDown={onKeyDown}>
      <div className="palette-backdrop absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={close} />
      <div role="dialog" aria-label="Швидкий пошук" className="palette relative w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-black/5">
        <div className="flex items-center gap-3 border-b border-zinc-100 px-4">
          <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" /></svg>
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSel(0);
            }}
            placeholder="3031, прізвище, розділ…"
            className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-zinc-400"
          />
          <kbd className="hidden rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-500 sm:block">Esc</kbd>
        </div>
        <ul ref={list} className="max-h-[55vh] overflow-y-auto p-2">
          {results.map((r, i) => (
            <li key={`${r.kind}${r.href}`}>
              <button
                onMouseEnter={() => setSel(i)}
                onClick={() => go(r.href)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors duration-100 ${sel === i ? "bg-zinc-900 text-white" : "text-zinc-800"}`}
              >
                <span className={`w-14 shrink-0 text-[11px] font-medium ${sel === i ? "text-white/60" : "text-zinc-400"}`}>{KIND[r.kind]}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{r.label}</span>
                {r.sub && <span className={`truncate text-xs ${sel === i ? "text-white/60" : "text-zinc-500"}`}>{r.sub}</span>}
              </button>
            </li>
          ))}
          {q.trim() && (
            <li>
              <button
                onMouseEnter={() => setSel(results.length)}
                onClick={() => go(`/search?q=${encodeURIComponent(q.trim())}`)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${sel === results.length ? "bg-zinc-900 text-white" : "text-zinc-600"}`}
              >
                <span className="w-14 shrink-0 text-[11px] font-medium opacity-60">Усюди</span>
                Шукати «{q.trim()}» у документах, витратах, усьому
              </button>
            </li>
          )}
        </ul>
        <div className="hidden items-center gap-4 border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-400 sm:flex">
          <span>↑↓ вибрати</span>
          <span>↵ відкрити</span>
          <span className="ml-auto">⌘K — відкрити будь-де</span>
        </div>
      </div>
    </div>
  );
}

/** Кнопка в шапці, що відкриває швидкий пошук. */
export function PaletteButton({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("kt-palette"))}>
      {children}
    </button>
  );
}
