"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/** Кнопка форми, яка блокується після першого натискання — подвійний клік нічого не дублює. */
export function PendingButton({ children, className, confirm }: { children: ReactNode; className?: string; confirm?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      className={className}
      disabled={pending}
      aria-busy={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      style={pending ? { opacity: 0.5, pointerEvents: "none" } : undefined}
    >
      {children}
    </button>
  );
}
