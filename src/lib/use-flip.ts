"use client";

import { useLayoutEffect, useRef } from "react";

/** Плавне перевпорядкування: елементи з data-flip їдуть зі старого місця на нове, а нові виринають. */
export function useFlip<T extends HTMLElement>(signature: string) {
  const box = useRef<T>(null);
  const was = useRef<Map<string, { x: number; y: number }> | null>(null);
  useLayoutEffect(() => {
    if (!box.current) return;
    const now = new Map<string, { x: number; y: number }>();
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const el of box.current.querySelectorAll<HTMLElement>("[data-flip]")) {
      const key = el.dataset.flip!;
      const at = { x: el.offsetLeft, y: el.offsetTop };
      now.set(key, at);
      const old = was.current?.get(key);
      if (!was.current || calm) continue;
      if (!old) el.animate([{ opacity: 0, transform: "scale(.92)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
      else if (old.x !== at.x || old.y !== at.y) el.animate([{ transform: `translate(${old.x - at.x}px, ${old.y - at.y}px)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    was.current = now;
  }, [signature]);
  return box;
}
