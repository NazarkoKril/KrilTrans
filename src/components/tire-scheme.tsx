import { axlesOf, openProblem, wheelPositions, wheelState, type WheelState } from "@/lib/tires";
import type { Tire, TireEvent, Vehicle } from "@/lib/types";

const FILL: Record<WheelState, string> = {
  ok: "#27272a",
  worn: "#d97706",
  problem: "#e11d48",
  empty: "#e4e4e7",
};

/**
 * Схема коліс зверху: кабіна вгорі, осі по порядку. Кожне колесо — кнопка.
 * Червоне — пробите чи пошкоджене, жовте — протектор менше 5 мм, сіре — шини немає.
 */
export function TireScheme({
  vehicle,
  tires,
  events,
  href,
  selected,
  compact = false,
}: {
  vehicle: Vehicle;
  tires: Tire[];
  events: TireEvent[];
  href: (pos: string) => string;
  selected?: string | null;
  compact?: boolean;
}) {
  const axles = axlesOf(vehicle);
  const truck = vehicle.kind === "truck";
  // Однакова геометрія для фури й причепа: схеми стоять поруч і мають збігатися по висоті.
  const W = 220;
  const wheelW = 20;
  const wheelH = 44;
  const pair = 3; // щілина між спареними колесами
  const top = 100; // перша вісь
  const gap = 80;
  const H = top + gap * (axles.length - 1) + 64;
  const bodyW = 84;
  const bodyX = (W - bodyW) / 2;
  const hub = 5; // від кузова до колеса
  const byPos = new Map(tires.filter((t) => t.vehicle_id === vehicle.id && t.status === "on" && t.kind !== "rim").map((t) => [t.position, t]));
  const positions = wheelPositions(vehicle);
  const hasDual = axles.some((n) => n === 2);
  const reach = wheelW * (hasDual ? 2 : 1) + (hasDual ? pair : 0);

  /** Ближнє до кузова колесо — внутрішнє (або одинарне), зовнішнє — далі. */
  const xOf = (side: "L" | "R", slot: "O" | "I" | "") => {
    const inner = side === "L" ? bodyX - hub - wheelW : bodyX + bodyW + hub;
    if (slot !== "O") return inner;
    return side === "L" ? inner - wheelW - pair : inner + wheelW + pair;
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={compact ? "mx-auto w-44" : "mx-auto w-full max-w-[260px]"} role="img" aria-label="Схема коліс">
      {/* кузов */}
      {truck ? (
        <>
          <rect x={bodyX - 10} y={8} width={bodyW + 20} height={56} rx={14} fill="#a1a1aa" opacity={0.35} />
          <text x={W / 2} y={40} textAnchor="middle" fontSize={11} fill="#52525b">кабіна</text>
        </>
      ) : (
        <>
          <line x1={W / 2} y1={20} x2={W / 2} y2={70} stroke="#a1a1aa" strokeWidth={4} strokeLinecap="round" />
          <circle cx={W / 2} cy={20} r={5} fill="#a1a1aa" />
        </>
      )}
      <rect x={bodyX} y={70} width={bodyW} height={H - 82} rx={8} fill="#a1a1aa" opacity={0.18} />
      {axles.map((_, i) => {
        const y = top + gap * i;
        return (
          <g key={i}>
            <line x1={bodyX - hub - reach + wheelW / 2} y1={y} x2={bodyX + bodyW + hub + reach - wheelW / 2} y2={y} stroke="#71717a" strokeWidth={3} strokeLinecap="round" />
            <circle cx={W / 2} cy={y} r={9} fill="#fff" stroke="#a1a1aa" />
            <text x={W / 2} y={y + 3.5} textAnchor="middle" fontSize={10} fontWeight={600} fill="#52525b">{i + 1}</text>
          </g>
        );
      })}
      {positions.map((p) => {
        const tire = byPos.get(p.code);
        const state = wheelState(tire, openProblem(events, vehicle.id, p.code));
        const y = top + gap * (p.axle - 1) - wheelH / 2;
        const x = xOf(p.side, p.slot);
        const isSel = selected === p.code;
        return (
          <a key={p.code} href={href(p.code)} aria-label={p.label}>
            <title>{`${p.label}${tire ? ` · ${tire.brand ?? ""} ${tire.tread_mm != null ? `· ${tire.tread_mm} мм` : ""}` : " · шини немає"}`}</title>
            <rect
              x={x}
              y={y}
              width={wheelW}
              height={wheelH}
              rx={5}
              fill={FILL[state]}
              stroke={isSel ? "#2563eb" : "transparent"}
              strokeWidth={isSel ? 4 : 0}
              className="cursor-pointer transition-opacity hover:opacity-80"
            />
            {state === "problem" && <text x={x + wheelW / 2} y={y + wheelH / 2 + 4} textAnchor="middle" fontSize={13} fill="#fff" fontWeight={700}>!</text>}
          </a>
        );
      })}
    </svg>
  );
}

export function TireLegend() {
  return (
    <div className="mx-auto grid max-w-md grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-zinc-500 sm:grid-cols-4">
      {[["bg-zinc-800", "в нормі"], ["bg-amber-600", "протектор < 5 мм"], ["bg-rose-600", "пробито"], ["bg-zinc-200 ring-1 ring-zinc-300", "немає шини"]].map(([c, t]) => (
        <span key={t} className="flex items-center gap-1.5 whitespace-nowrap"><span className={`h-3.5 w-2 shrink-0 rounded-sm ${c}`} />{t}</span>
      ))}
    </div>
  );
}
