import { describe, expect, it } from "vitest";
import { BOOK_KINDS, bookOptions, bookQuery } from "./book-options";
import { bookEntries, bookTotals, filterBook, kmAt } from "./service-book";
import type { Vehicle } from "./types";

const v = { id: "v", kind: "truck", axles: null } as Vehicle;
const ex = (id: string, more: object) => ({ id, vehicle_id: "v", category: "repair", amount: 100, currency: "UAH", spent_on: "2026-03-01", description: "x", ...more });
const data = (more: object) => ({ everyExpense: [], events: [], tireEvents: [], tires: [], problems: [], changeLog: [], handovers: [], ...more }) as never;

describe("технічна книжка", () => {
  it("один наряд — один запис, чужі машини й пальне не потрапляють", () => {
    const list = bookEntries(v, data({ everyExpense: [ex("1", { external_id: "N1", description: "Наряд 7: колодки" }), ex("2", { external_id: "N1", description: "Наряд 7: диски", amount: 50.5 }), ex("3", { vehicle_id: "z" }), ex("4", { category: "fuel" })] }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ title: "Наряд 7", sum: 150.5, items: [{ text: "колодки" }, { text: "диски" }] });
  });
  it("одна накладна, поставлена в різні дні, — різні записи", () => {
    expect(bookEntries(v, data({ everyExpense: [ex("1", { inbox_id: "i", source: "stock" }), ex("2", { inbox_id: "i", source: "stock", spent_on: "2026-04-01" })] }))).toHaveLength(2);
  });
  it("ТО впізнає словом, а не частиною слова", () => {
    const kind = (description: string) => bookEntries(v, data({ everyExpense: [ex("1", { description })] }))[0].kind;
    expect([kind("ТО-2, олива"), kind("Планове ТО"), kind("Автономка"), kind("Мотор"), kind("Тормоза")]).toEqual(["service", "service", "repair", "repair", "repair"]);
  });
  it("шини: подія і витрата того дня разом, пробіг точний", () => {
    const list = bookEntries(v, data({ everyExpense: [ex("1", { category: "tires", description: "Шина Michelin" })], tireEvents: [{ vehicle_id: "v", position: "1L", date: "2026-03-01", kind: "install", odometer_km: 5000, note: null, created_at: "a" }] }));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: "tires", km: 5000, kmNear: false, sum: 100 });
  });
  it("пробіг лише з близького запису", () => {
    const r = [{ date: "2026-03-05", km: 10 }, { date: "2026-01-01", km: 5 }];
    expect(kmAt(r, "2026-03-01")).toEqual({ km: 10, near: true });
    expect(kmAt(r, "2026-02-01")).toEqual({ km: null, near: false });
  });
  it("період, види й валюти", () => {
    const list = bookEntries(v, data({ everyExpense: [ex("1", {}), ex("2", { currency: "EUR", spent_on: "2025-01-01", category: "parts" })] }));
    expect(bookTotals(list)).toEqual([{ cur: "€", sum: 100 }, { cur: "₴", sum: 100 }]);
    expect(filterBook(list, { from: "2026-01-01", to: null, kinds: BOOK_KINDS, prices: true })).toHaveLength(1);
    const o = { from: "2026-01-01", to: null, kinds: ["repair" as const], prices: false };
    expect(bookOptions(new URLSearchParams(bookQuery(o)))).toEqual(o);
  });
});
