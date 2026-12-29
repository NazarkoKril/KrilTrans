"use client";

import { useLayoutEffect, useRef } from "react";

// Де підкладка стояла востаннє: після переходу на іншу сторінку вона їде звідти, а не з'являється стрибком.
const last = new Map<string, { x: number; w: number }>();

/**
 * Підкладка перемикача, що плавно переїжджає до вибраного пункту.
 * Стоїть першою в контейнері з `relative`; вибраний пункт має data-on="true".
 * Поки сторінка ще без JavaScript, вибраний пункт зафарбований сам (див. [data-pill] у globals.css).
 */
export function SlidePill({ id, active, className = "bg-zinc-900 rounded-xl" }: { id: string; active: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current;
    const box = pill?.parentElement;
    if (!pill || !box) return;
    const place = (animate: boolean) => {
      const el = box.querySelector<HTMLElement>(':scope > [data-on="true"]');
      if (!el) {
        pill.style.opacity = "0";
        return;
      }
      const from = last.get(id);
      const to = { x: el.offsetLeft, w: el.offsetWidth };
      const set = (p: { x: number; w: number }) => {
        pill.style.width = `${p.w}px`;
        pill.style.transform = `translateX(${p.x}px)`;
      };
      pill.style.top = `${el.offsetTop}px`;
      pill.style.height = `${el.offsetHeight}px`;
      if (animate && from && !pill.style.width) {
        pill.style.transition = "none";
        set(from);
        void pill.offsetWidth;
      }
      pill.style.transition = animate && from ? "" : "none";
      pill.style.opacity = "1";
      set(to);
      last.set(id, to);
      box.dataset.pill = "on";
    };
    place(true);
    // Якщо вибраний пункт схований за краєм — прокручуємо лише сам перемикач, не сторінку.
    const el = box.querySelector<HTMLElement>(':scope > [data-on="true"]');
    if (el && box.scrollWidth > box.clientWidth) box.scrollTo({ left: el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) first = false;
      else place(false);
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [active, id]);
  return <span ref={ref} aria-hidden className={`slide-pill ${className}`} />;
}
