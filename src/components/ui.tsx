import Link from "next/link";
import type { ReactNode } from "react";
import { daysLeftLabel, expiryState, type ExpiryState } from "@/lib/domain";
import type { Direction } from "@/lib/types";

export function Badge({ tone, children }: { tone: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>
      {children}
    </span>
  );
}

const EXPIRY_TONE: Record<ExpiryState, string> = {
  expired: "bg-rose-600 text-white",
  week: "bg-rose-100 text-rose-800",
  soon: "bg-amber-100 text-amber-800",
  ok: "bg-emerald-50 text-emerald-700",
  none: "bg-zinc-100 text-zinc-600",
};

export function ExpiryBadge({ date, today }: { date: string | null; today: string }) {
  return <Badge tone={EXPIRY_TONE[expiryState(date, today)]}>{daysLeftLabel(date, today)}</Badge>;
}

export function DirectionDot({ direction }: { direction?: Direction }) {
  if (!direction) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
      <span className="size-2 rounded-full" style={{ background: direction.color }} />
      {direction.name}
    </span>
  );
}

export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`tile min-w-0 p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold text-zinc-800">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Stat({ label, value, hint, href, dark }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; dark?: boolean }) {
  const body = (
    <div className={`${dark ? "tile-dark" : "tile"} flex h-full flex-col p-4 transition hover:-translate-y-0.5 sm:p-5`}>
      <div className={`text-xs font-medium ${dark ? "text-[#a1a1aa]" : "text-zinc-500"}`}>{label}</div>
      <div className="num mt-3 text-3xl sm:text-4xl">{value}</div>
      {hint && <div className={`mt-1 text-xs ${dark ? "text-[#a1a1aa]" : "text-zinc-500"}`}>{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-sm text-zinc-500">{children}</p>;
}

/** Розгортний блок з формою, працює без JavaScript. */
export function Disclosure({ label, children, open = false }: { label: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="group rounded-2xl border border-zinc-200 bg-white" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">
        {label}
        <span className="text-zinc-400 transition group-open:rotate-45">＋</span>
      </summary>
      <div className="border-t border-zinc-100 p-4">{children}</div>
    </details>
  );
}
