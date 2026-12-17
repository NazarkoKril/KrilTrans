"use client";

import { useState, useTransition } from "react";
import { setTheme } from "@/lib/actions";

const THEMES = [
  { id: "light", label: "Світла", icon: "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z" },
  { id: "dark", label: "Темна", icon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" },
  { id: "system", label: "Як у системі", icon: "M3 5h18v11H3zM8 21h8M12 16v5" },
] as const;

type ThemeId = (typeof THEMES)[number]["id"];

/** Перемикач теми: міняє вигляд одразу, а вибір запам'ятовує на сервері. */
export function ThemeToggle({ initial }: { initial: string }) {
  const [theme, set] = useState<ThemeId>((THEMES.find((t) => t.id === initial)?.id ?? "system") as ThemeId);
  const [, start] = useTransition();
  const current = THEMES.find((t) => t.id === theme)!;
  const next = THEMES[(THEMES.findIndex((t) => t.id === theme) + 1) % THEMES.length];

  function apply(e: React.MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const swap = () => {
      root.classList.remove("light", "dark", "theme-system");
      root.classList.add(next.id === "system" ? "theme-system" : next.id);
    };
    // Нова тема розходиться колом від кнопки (де браузер це вміє).
    const vt = (document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> } }).startViewTransition;
    if (vt && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const r = e.currentTarget.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.classList.add("kt-theme-vt");
      const t = vt.call(document, swap);
      t.ready.then(() =>
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 650, easing: "cubic-bezier(0.65, 0, 0.35, 1)", pseudoElement: "::view-transition-new(root)" },
        ),
      );
      t.finished.finally(() => root.classList.remove("kt-theme-vt"));
    } else swap();
    set(next.id);
    const form = new FormData();
    form.set("theme", next.id);
    start(() => setTheme(form));
  }

  return (
    <button
      type="button"
      onClick={apply}
      data-theme-toggle
      title={`Тема: ${current.label}. Натисніть — буде «${next.label}»`}
      aria-label={`Тема: ${current.label}`}
      className="flex size-9 items-center justify-center rounded-full text-zinc-500 transition hover:bg-white hover:text-zinc-900"
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d={current.icon} />
      </svg>
    </button>
  );
}
