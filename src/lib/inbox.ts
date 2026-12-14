import { normalizePlate } from "./act";
import type { InboxItem, InboxMail, Vehicle } from "./types";

export interface ExtractedItem {
  plate: string | null;
  description: string;
  category: InboxItem["category"];
  amount: number | null;
  currency: string;
  date: string | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Знаходить машину за номером (фура чи причіп; кирилиця й латиниця — однаково). */
export function findVehicle(plate: string | null, vehicles: Vehicle[]): Vehicle | undefined {
  if (!plate) return undefined;
  const p = normalizePlate(plate);
  if (p.length < 6) return undefined;
  return vehicles.find((v) => normalizePlate(v.plate) === p);
}

/** Рядки від ШІ → рядки «Вхідних» з уже знайденими машинами. */
export function toInboxItems(items: ExtractedItem[], vehicles: Vehicle[]): InboxItem[] {
  return items.map((i) => ({
    plate: i.plate,
    vehicle_id: findVehicle(i.plate, vehicles)?.id ?? null,
    description: i.description.trim(),
    category: i.category,
    amount: i.amount !== null && Number.isFinite(i.amount) && i.amount > 0 ? Math.round(i.amount * 100) / 100 : null,
    currency: (i.currency || "UAH").toUpperCase().replace("ГРН", "UAH"),
    spent_on: i.date && ISO.test(i.date) ? i.date : null,
    expense_id: null,
  }));
}

/** Чи можна записати рядок як витрату без людини: є машина, сума й дата. */
export const autoReady = (i: InboxItem) => Boolean(i.vehicle_id && i.amount && i.spent_on && !i.expense_id);

export function inboxStatus(mail: Pick<InboxMail, "kind" | "items" | "act_ids" | "note">): InboxMail["status"] {
  if (mail.items.length === 0) {
    if (mail.act_ids.length > 0) return "done";
    if (mail.kind === "other" && !mail.note) return "ignored";
    return "review";
  }
  return mail.items.every((i) => i.expense_id) ? "done" : "review";
}
