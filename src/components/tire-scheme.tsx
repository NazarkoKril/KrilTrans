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
  const W = 220;
  const wheelW = 20;
  const wheelH = 44;
  const top = truck ? 96 : 56;
  const gap = 78;
  const H = top + gap * (axles.length - 1) + 70;
  const bodyX = 62;
  const bodyW = W - bodyX * 2;
  const byPos = new Map(tires.filter((t) => t.vehicle_id === vehicle.id && t.status === "on" && t.kind !== "rim").map((t) => [t.position, t]));
  const positions = wheelPositions(vehicle);

  const xOf = (side: "L" | "R", slot: "O" | "I" | "") => {
    const outer = side === "L" ? bodyX - wheelW - 6 : bodyX + bodyW + 6;
    if (slot !== "I") return outer;
    return side === "L" ? outer + wheelW + 3 : outer - wheelW - 3;
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={compact ? "mx-auto w-44" : "mx-auto w-full max-w-[260px]"} role="img" aria-label="Схема коліс">
      {/* кузов */}
      {truck ? (
        <>
          <rect x={bodyX - 8} y={10} width={bodyW + 16} height={58} rx={14} fill="#a1a1aa" opacity={0.35} />
          <text x={W / 2} y={44} textAnchor="middle" fontSize={11} fill="#52525b">кабіна</text>
          <rect x={bodyX} y={74} width={bodyW} height={H - 84} rx={8} fill="#a1a1aa" opacity={0.18} />
        </>
      ) : (
        <>
          <line x1={W / 2} y1={4} x2={W / 2} y2={30} stroke="#a1a1aa" strokeWidth={4} strokeLinecap="round" />
          <rect x={bodyX} y={30} width={bodyW} height={H - 40} rx={8} fill="#a1a1aa" opacity={0.18} />
        </>
      )}
      {axles.map((_, i) => {
        const y = top + gap * i;
        return (
          <g key={i}>
            <line x1={bodyX - 4} y1={y} x2={bodyX + bodyW + 4} y2={y} stroke="#71717a" strokeWidth={3} />
            <text x={W / 2} y={y - 6} textAnchor="middle" fontSize={10} fill="#71717a">{i + 1}</text>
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
    <div className="flex flex-wrap justify-center gap-3 text-xs text-zinc-500">
      <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-zinc-800" /> в нормі</span>
      <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-amber-600" /> протектор &lt; 5 мм</span>
      <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-rose-600" /> пробито / пошкоджено</span>
      <span className="flex items-center gap-1"><span className="size-2.5 rounded-sm bg-zinc-200" /> немає шини</span>
    </div>
  );
}
