import Link from "next/link";
import { CircleCheck, Inbox, SearchX } from "lucide-react";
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
    <div className={`${dark ? "tile-dark" : "tile"} lift flex h-full flex-col p-4 sm:p-5`}>
      <div className={`text-xs font-medium ${dark ? "text-[#a1a1aa]" : "text-zinc-500"}`}>{label}</div>
      <div className="num mt-3 text-3xl sm:text-4xl">{value}</div>
      {hint && <div className={`mt-1 text-xs ${dark ? "text-[#a1a1aa]" : "text-zinc-500"}`}>{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

const textOf = (n: ReactNode): string =>
  typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : "";

/** Порожній стан: «усе добре» — зелена галочка, «нічого не знайдено» — лупа, решта — порожня скринька. */
export function Empty({ children, kind }: { children: ReactNode; kind?: "done" | "search" | "empty" }) {
  const t = textOf(children);
  const k =
    kind ??
    (/знайд/i.test(t)
      ? "search"
      : /^(Усе|Усі|На всіх|Найближчим|Документи .*в порядку)|немає$|в нормі|в порядку/i.test(t) && !/ще немає|не записано|порожн/i.test(t)
        ? "done"
        : "empty");
  const Icon = k === "done" ? CircleCheck : k === "search" ? SearchX : Inbox;
  return (
    <div className={`empty-state flex flex-col items-center gap-2 rounded-2xl border border-dashed p-5 text-center text-sm ${k === "done" ? "border-emerald-200 bg-emerald-50/40 text-emerald-800" : "border-zinc-300 text-zinc-500"}`}>
      <span className={`grid size-10 place-items-center rounded-full ${k === "done" ? "bg-emerald-100 text-emerald-600" : "bg-zinc-100 text-zinc-400"}`}>
        <Icon className="size-5" strokeWidth={1.8} />
      </span>
      <div>{children}</div>
    </div>
  );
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
