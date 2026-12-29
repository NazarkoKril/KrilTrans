"use client";

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

/**
 * Кнопка форми, яка блокується після першого натискання — подвійний клік нічого не дублює.
 * Поки сервер працює, на натиснутій кнопці крутиться кільце.
 */
export function PendingButton({ children, className, confirm }: { children: ReactNode; className?: string; confirm?: string }) {
  const { pending } = useFormStatus();
  const [clicked, setClicked] = useState(false);
  // Форма відпрацювала — забуваємо клік, щоб кільце не з'явилося від сусідньої кнопки.
  const [was, setWas] = useState(false);
  if (was !== pending) {
    setWas(pending);
    if (!pending) setClicked(false);
  }
  return (
    <button
      className={`${className ?? ""}${pending ? (clicked ? " is-busy" : " is-waiting") : ""}`}
      disabled={pending}
      aria-busy={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
        else setClicked(true);
      }}
    >
      {children}
    </button>
  );
}
