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

/** Рядок рознесено: записано на машину або відправлено на склад. */
export const itemDone = (i: InboxItem) => Boolean(i.expense_id || i.stock_ids?.length);

/** Скільки штук у позиції рахунку: «4 шт», «×2», «2 x». Без числа — 1. */
export function stockQty(text: string): number {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(?:шт|компл|л(?![а-яіїєґ])|x\b|×)|[x×]\s*(\d+(?:[.,]\d+)?)/i);
  const n = m ? Number((m[1] ?? m[2]).replace(",", ".")) : 1;
  return n > 0 && n < 1000 ? n : 1;
}

/** Чи можна записати рядок як витрату без людини: є машина, сума й дата. */
export const autoReady = (i: InboxItem) => Boolean(i.vehicle_id && i.amount && i.spent_on && !i.expense_id);

export function inboxStatus(mail: Pick<InboxMail, "kind" | "items" | "act_ids" | "note">): InboxMail["status"] {
  if (mail.items.length === 0) {
    if (mail.act_ids.length > 0) return "done";
    if (mail.kind === "other" && !mail.note) return "ignored";
    return "review";
  }
  return mail.items.every(itemDone) ? "done" : "review";
}

/** Що людина вибрала для рядка в таблиці розподілу. */
export interface SplitRow {
  vehicle_id: string | null;
  amount: number | null;
  category: InboxItem["category"];
  description: string;
}

export type SplitStep =
  | { op: "keep"; index: number }
  | { op: "create"; index: number }
  | { op: "update"; index: number; moved: boolean }
  | { op: "remove"; index: number };

/**
 * Порівнює рядки листа з тим, що вибрала людина, і каже, що зробити з витратами:
 * записати нову, оновити (перенести на іншу машину чи змінити суму) або прибрати.
 */
export function planSplit(items: InboxItem[], rows: SplitRow[]): SplitStep[] {
  return items.map((item, index) => {
    const row = rows[index];
    if (!row || item.stock_ids?.length) return { op: "keep", index };
    const ready = Boolean(row.vehicle_id && row.amount && row.amount > 0);
    if (!item.expense_id) return ready ? { op: "create", index } : { op: "keep", index };
    if (!row.vehicle_id) return { op: "remove", index };
    const changed =
      row.vehicle_id !== item.vehicle_id || row.amount !== item.amount || row.category !== item.category || row.description !== item.description;
    return changed && ready ? { op: "update", index, moved: row.vehicle_id !== item.vehicle_id } : { op: "keep", index };
  });
}

/** Ділить позицію на дві частини: сума навпіл (копійки — першій), друга частина ще без витрати. */
export function splitItem(items: InboxItem[], index: number): InboxItem[] {
  const item = items[index];
  if (!item) return items;
  const total = item.amount ?? 0;
  const second = Math.floor((total / 2) * 100) / 100;
  const first = Math.round((total - second) * 100) / 100;
  const a = { ...item, amount: total ? first : null };
  const b: InboxItem = { ...item, amount: total ? second : null, expense_id: null, description: item.description };
  return [...items.slice(0, index), a, b, ...items.slice(index + 1)];
}

export const itemsTotal = (items: InboxItem[]) => Math.round(items.reduce((s, i) => s + (i.amount ?? 0), 0) * 100) / 100;
