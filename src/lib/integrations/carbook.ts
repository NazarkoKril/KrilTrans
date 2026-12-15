import { normalizePlate } from "../act";
import type { Expense, ExpenseCategory, Vehicle } from "../types";

/**
 * Наряд-замовлення з Carbook (СТО). Формат навмисно простий: його легко
 * заповнити і з API Carbook, і з їхнього експорту. Коли отримаємо доступ до
 * API (токен від СТО чи від Carbook), лишиться лише перетворити відповідь у цей вигляд.
 */
export interface CarbookOrder {
  /** Ідентифікатор наряду в Carbook — по ньому не завантажуємо двічі. */
  id: string;
  number?: string | null;
  date: string; // YYYY-MM-DD
  plate: string;
  vin?: string | null;
  odometer_km?: number | null;
  station?: string | null; // назва СТО
  mechanic?: string | null;
  complaint?: string | null; // що казав водій
  recommendation?: string | null; // що радить СТО на майбутнє
  services: { name: string; qty?: number; price?: number; amount: number }[];
  parts: { name: string; code?: string | null; brand?: string | null; qty?: number; price?: number; amount: number }[];
  total?: number | null;
  paid?: boolean | null;
  currency?: string;
}

export const CARBOOK_SOURCE = "carbook" as const;

/** Запчастини, що стосуються шин, — у категорію «шини». */
function partCategory(name: string): ExpenseCategory {
  return /шин|покрише|tyre|tire|диск колес/i.test(name) ? "tires" : "parts";
}

export function findByPlateOrVin(order: Pick<CarbookOrder, "plate" | "vin">, vehicles: Vehicle[]) {
  const p = normalizePlate(order.plate ?? "");
  return (
    vehicles.find((v) => normalizePlate(v.plate) === p) ??
    (order.vin ? vehicles.find((v) => v.vin && v.vin.toUpperCase() === order.vin!.toUpperCase()) : undefined)
  );
}

/**
 * Перетворює наряд у витрати машини: кожна робота й кожна запчастина — окремий рядок,
 * з номером наряду в описі, щоб пошук «наряд 1234» чи «колодки» знаходив усе.
 */
export function orderToExpenses(order: CarbookOrder, vehicle: Vehicle): Partial<Expense>[] {
  const tag = `Carbook${order.number ? ` №${order.number}` : ""}`;
  const base = {
    direction_id: vehicle.direction_id,
    vehicle_id: vehicle.id,
    driver_id: null,
    currency: order.currency ?? "UAH",
    spent_on: order.date,
    deduct_from_driver: false,
    source: "carbook" as const,
    external_id: order.id,
    supplier: order.station ?? "СТО (Carbook)",
    unpaid: order.paid === false,
    no_document: false,
  };
  const qty = (q?: number) => (q && q !== 1 ? ` ×${q}` : "");
  return [
    ...order.services.map((s) => ({ ...base, category: "repair" as const, amount: s.amount, description: `${tag}: ${s.name}${qty(s.qty)}` })),
    ...order.parts.map((p) => ({
      ...base,
      category: partCategory(p.name),
      amount: p.amount,
      description: `${tag}: ${p.name}${p.brand ? ` ${p.brand}` : ""}${p.code ? ` (${p.code})` : ""}${qty(p.qty)}`,
    })),
  ].filter((e) => e.amount > 0);
}

/** Перевірка: чи сходиться сума рядків з «Разом» наряду. */
export function orderMismatch(order: CarbookOrder) {
  if (order.total == null) return null;
  const sum = [...order.services, ...order.parts].reduce((s, x) => s + x.amount, 0);
  const diff = Math.round((order.total - sum) * 100) / 100;
  return Math.abs(diff) >= 1 ? diff : null;
}
