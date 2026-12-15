import type { Tire, TireEvent, Vehicle } from "./types";

/**
 * Схема осей: скільки коліс з кожного боку на кожній осі (1 — одинарні, 2 — спарені).
 * БДФ 6×2: передня вісь одинарна, ведуча спарена, задня підйомна одинарна.
 * Причіп БДФ на 2 осі: по одному колесу з кожного боку. Обидві схеми можна змінити в картці.
 */
export const DEFAULT_AXLES: Record<Vehicle["kind"], number[]> = {
  truck: [1, 2, 1],
  trailer: [1, 1],
};

export const AXLE_NAMES: Record<Vehicle["kind"], string[]> = {
  truck: ["Передня (керована)", "Ведуча", "Задня (підйомна)", "4-та вісь"],
  trailer: ["1-ша вісь", "2-га вісь", "3-тя вісь"],
};

export interface WheelPos {
  /** "2LO" = 2-га вісь, ліворуч, зовнішнє. */
  code: string;
  axle: number;
  side: "L" | "R";
  /** O — зовнішнє, I — внутрішнє (для спарених), "" — одинарне. */
  slot: "O" | "I" | "";
  label: string;
}

export function axlesOf(v: Pick<Vehicle, "kind" | "axles"> & { tire_layout?: number[] | null }): number[] {
  if (v.tire_layout?.length) return v.tire_layout;
  if (v.kind === "trailer" && v.axles && v.axles !== 2) return Array.from({ length: v.axles }, () => 1);
  return DEFAULT_AXLES[v.kind];
}

export function wheelPositions(v: Pick<Vehicle, "kind" | "axles"> & { tire_layout?: number[] | null }): WheelPos[] {
  const out: WheelPos[] = [];
  axlesOf(v).forEach((n, i) => {
    const axle = i + 1;
    for (const side of ["L", "R"] as const) {
      const slots: ("O" | "I" | "")[] = n === 2 ? ["O", "I"] : [""];
      for (const slot of slots) {
        const sideName = side === "L" ? "ліве" : "праве";
        const slotName = slot === "O" ? " зовнішнє" : slot === "I" ? " внутрішнє" : "";
        out.push({ code: `${axle}${side}${slot}`, axle, side, slot, label: `${axle}-ша вісь, ${sideName}${slotName}` });
      }
    }
  });
  return out;
}

/** Скільки пройшла шина: пробіг до встановлення + різниця одометра на цій машині. */
export function tireKm(t: Tire, vehicle?: Pick<Vehicle, "odometer_km"> | null) {
  const before = t.km_before ?? 0;
  if (t.status !== "on" || !vehicle?.odometer_km || t.installed_km == null) return before;
  return before + Math.max(0, vehicle.odometer_km - t.installed_km);
}

export type WheelState = "ok" | "worn" | "problem" | "empty";

/** Проблема — подія «пробито/пошкоджено» після останнього ремонту чи заміни. */
export function openProblem(events: TireEvent[], vehicleId: string, pos: string) {
  const mine = events
    .filter((e) => e.vehicle_id === vehicleId && e.position === pos)
    .sort((a, b) => (a.date === b.date ? a.created_at.localeCompare(b.created_at) : a.date.localeCompare(b.date)));
  let open: TireEvent | null = null;
  for (const e of mine) {
    if (e.kind === "puncture" || e.kind === "damage") open = e;
    if (e.kind === "repair" || e.kind === "install" || e.kind === "remove") open = null;
  }
  return open;
}

export const MIN_TREAD_MM = 5;

export function wheelState(tire: Tire | undefined, problem: TireEvent | null): WheelState {
  if (!tire) return "empty";
  if (problem) return "problem";
  if (tire.tread_mm != null && tire.tread_mm < MIN_TREAD_MM) return "worn";
  return "ok";
}

export const TIRE_KIND: Record<NonNullable<Tire["kind"]>, string> = {
  tire: "Шина",
  rim: "Диск",
  wheel: "Колесо (шина на диску)",
};

export const TIRE_STATUS: Record<Tire["status"], string> = {
  stock: "На складі",
  on: "На машині",
  repair: "У ремонті",
  scrapped: "Списано",
};

/** Шина (чи колесо) на позиції — те, що малюється на схемі. Диск окремо. */
export const isRim = (t: Pick<Tire, "kind">) => t.kind === "rim";

/** Коротка назва для списків: «Michelin X MultiWay 315/70 R22.5 · 2023». */
export function tireTitle(t: Tire) {
  return [t.brand ?? (t.kind ? TIRE_KIND[t.kind] : "Шина"), t.size, t.year ? `${t.year} р.` : null].filter(Boolean).join(" · ");
}

export const TIRE_EVENT: Record<TireEvent["kind"], string> = {
  install: "Встановлено",
  remove: "Знято",
  puncture: "Пробито",
  damage: "Пошкоджено",
  repair: "Відремонтовано",
  rotate: "Переставлено",
  tread: "Заміряно протектор",
  scrap: "Списано",
};
