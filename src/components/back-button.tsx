"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

const Arrow = () => (
  <span className="back-dot" aria-hidden>
    <ArrowLeft className="size-5" strokeWidth={2.5} />
    <ArrowLeft className="size-5" strokeWidth={2.5} />
  </span>
);

/** Кнопка «Назад» на сторінку вище: одна на всю програму. */
export function BackLink({ href, children, className = "mb-4" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={`back print:hidden ${className}`}>
      <Arrow />
      {children}
    </Link>
  );
}

export function BackButton() {
  return (
    <button type="button" onClick={() => history.back()} className="back">
      <Arrow />
      Назад
    </button>
  );
}
