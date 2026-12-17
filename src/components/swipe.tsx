"use client";

import { useRef, useState } from "react";
import { haptic } from "@/components/nav";

const LIMIT = 96;

/**
 * На телефоні картку запиту можна змахнути: вправо — погодити, вліво — відхилити.
 * Натискає ту саму кнопку форми, що й палець, тож логіка не дублюється. Мишкою — звичайні кнопки.
 */
export function Swipe({
  children,
  right = "approve",
  left = "reject",
}: {
  children: React.ReactNode;
  /** Яку кнопку форми натискає свайп вправо; null — свайп вправо вимкнено. */
  right?: string | null;
  left?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const armed = useRef(false);
  const [dx, setDx] = useState(0);
  const [drag, setDrag] = useState(false);
  const [gone, setGone] = useState<0 | 1 | -1>(0);

  const button = (dir: 1 | -1) => {
    const v = dir > 0 ? right : left;
    return v
      ? (box.current?.querySelector<HTMLButtonElement>(`form button[name="decision"][value="${v}"]`) ?? null)
      : null;
  };

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || gone) return;
    if ((e.target as HTMLElement).closest("a,button,input,select,textarea")) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const move = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const x = e.clientX - s.x;
    if (!drag) {
      // Вертикальний рух — це прокрутка сторінки, не свайп.
      if (Math.abs(e.clientY - s.y) > 12 && Math.abs(e.clientY - s.y) > Math.abs(x)) {
        start.current = null;
        return;
      }
      if (Math.abs(x) < 10) return;
      setDrag(true);
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* вказівник уже відпущено */
      }
    }
    const ok = button(x > 0 ? 1 : -1) != null;
    const v = ok ? x : x / 4;
    setDx(v);
    const now = ok && Math.abs(v) > LIMIT;
    if (now !== armed.current) {
      armed.current = now;
      haptic(now ? 14 : 6);
    }
  };
  const up = () => {
    start.current = null;
    if (!drag) return;
    setDrag(false);
    if (armed.current) {
      const dir = dx > 0 ? 1 : -1;
      armed.current = false;
      setGone(dir);
      setDx(dir * (box.current?.clientWidth ?? 400));
      haptic(20);
      const b = button(dir);
      setTimeout(() => b?.form?.requestSubmit(b), 220);
    } else setDx(0);
  };

  const k = Math.min(1, Math.abs(dx) / LIMIT);
  return (
    <div ref={box} className="relative overflow-hidden rounded-2xl">
      <div
        aria-hidden
        className={`absolute inset-0 flex items-center px-5 text-sm font-semibold text-white ${dx >= 0 ? "justify-start bg-emerald-600" : "justify-end bg-rose-600"}`}
        style={{ opacity: dx ? 0.35 + k * 0.65 : 0 }}
      >
        <span style={{ transform: `scale(${0.8 + k * 0.25})` }} className="transition-transform">
          {dx >= 0 ? "✓ Погодити" : "Відхилити ✕"}
        </span>
      </div>
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="relative bg-[var(--paper)]"
        style={{
          transform: `translateX(${dx}px)`,
          transition: drag ? "none" : "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)",
          touchAction: "pan-y",
        }}
      >
        {children}
      </div>
    </div>
  );
}
