import "server-only";
import { addDays } from "../domain";
import type { Store } from "../store";
import { findByPlateOrVin, orderMismatch, orderToExpenses, type CarbookOrder } from "./carbook";

export type CarbookResult =
  | { id: string; status: "imported"; expenses: number; vehicle: string; warning?: string }
  | { id: string; status: "skipped" | "unknown_vehicle" | "invalid"; reason: string };

/** Завантажує наряди Carbook: витрати на машину, пробіг, порада СТО в календар. */
export async function importCarbookOrders(store: Store, orders: CarbookOrder[]): Promise<CarbookResult[]> {
  const vehicles = await store.all("vehicles");
  const known = new Set((await store.all("expenses")).map((e) => e.external_id).filter(Boolean));
  const out: CarbookResult[] = [];
  for (const o of orders) {
    if (!o?.id || !o.date || !/^\d{4}-\d{2}-\d{2}$/.test(o.date) || !Array.isArray(o.services) || !Array.isArray(o.parts)) {
      out.push({ id: String(o?.id ?? "?"), status: "invalid", reason: "Немає id, дати чи списків робіт і запчастин" });
      continue;
    }
    if (known.has(o.id)) {
      out.push({ id: o.id, status: "skipped", reason: "Цей наряд уже завантажено" });
      continue;
    }
    const v = findByPlateOrVin(o, vehicles);
    if (!v) {
      out.push({ id: o.id, status: "unknown_vehicle", reason: `Машини ${o.plate} немає в автопарку` });
      continue;
    }
    const rows = orderToExpenses(o, v);
    for (const r of rows) await store.insert("expenses", r);
    if (o.odometer_km && (!v.odometer_km || o.odometer_km > v.odometer_km)) await store.update("vehicles", v.id, { odometer_km: Math.round(o.odometer_km) });
    if (o.recommendation?.trim()) {
      await store.insert("calendar_events", {
        kind: "service",
        title: `СТО радить: ${o.recommendation.trim().slice(0, 120)}`,
        vehicle_id: v.id,
        driver_id: null,
        starts_on: addDays(o.date, 30),
        ends_on: null,
        original_starts_on: null,
        done: false,
        notes: `${o.station ?? "Carbook"}${o.number ? `, наряд №${o.number}` : ""}`,
      });
    }
    const diff = orderMismatch(o);
    out.push({ id: o.id, status: "imported", expenses: rows.length, vehicle: v.plate, ...(diff ? { warning: `Сума рядків відрізняється від «Разом» на ${diff}` } : {}) });
  }
  return out;
}
