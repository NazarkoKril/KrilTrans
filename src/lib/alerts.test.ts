import { describe, expect, it } from "vitest";
import { debtsBySupplier, findDuplicates, noDocumentSummary } from "./alerts";
import { search } from "./search";
import type { Expense, Vehicle } from "./types";

const exp = (p: Partial<Expense>): Expense => ({
  id: Math.random().toString(36).slice(2),
  direction_id: "np",
  vehicle_id: "v1",
  driver_id: null,
  category: "parts",
  amount: 1000,
  currency: "UAH",
  spent_on: "2026-12-10",
  description: null,
  deduct_from_driver: false,
  ...p,
});

describe("дублі чеків", () => {
  it("знаходить ту саму суму на тій самій машині в сусідні дні", () => {
    const a = exp({ id: "a" });
    const b = exp({ id: "b", spent_on: "2026-12-12" });
    const c = exp({ id: "c", vehicle_id: "v2" });
    const d = exp({ id: "d", spent_on: "2026-12-20" });
    expect(findDuplicates([a, b, c, d]).map((g) => g.map((x) => x.id))).toEqual([["a", "b"]]);
  });
  it("не показує пару, яку позначили «не дубль»", () => {
    expect(findDuplicates([exp({ id: "a" }), exp({ id: "b", dup_ok: true })])).toEqual([]);
  });
});

describe("борги і без документа", () => {
  it("групує неоплачені рахунки за постачальником", () => {
    const r = debtsBySupplier([
      exp({ unpaid: true, supplier: "СТО Захід", amount: 5200 }),
      exp({ unpaid: true, supplier: "СТО Захід", amount: 800, spent_on: "2026-11-01" }),
      exp({ unpaid: false, supplier: "СТО Захід", amount: 999 }),
      exp({ unpaid: true, description: "Inter Cars: фільтр", amount: 300 }),
    ]);
    expect(r.map((x) => [x.supplier, x.total, x.oldest])).toEqual([["СТО Захід", 6000, "2026-11-01"], ["Inter Cars", 300, "2026-12-10"]]);
  });
  it("рахує витрати без документа по гаманцях", () => {
    const s = noDocumentSummary(
      [
        exp({ amount: 21000, wallet: "Готівка батька", no_document: true }),
        exp({ amount: 17400, no_document: true }),
        exp({ amount: 500, receipt_path: "r.jpg" }),
        exp({ amount: 700, source: "email", inbox_id: "m" }),
      ],
      "2026-12",
    );
    expect(s.total).toBe(38400);
    expect(s.byWallet).toEqual([["Готівка батька", 21000], ["не вказано", 17400]]);
  });
});

describe("пошук", () => {
  const v = { id: "v1", plate: "BC 3031 HI", alias: "Біла", kind: "truck", current_driver_id: "d1" } as Vehicle;
  const data = {
    allVehicles: [v],
    drivers: [{ id: "d1", full_name: "Петренко Іван", phone: "+380671234567" } as never],
    documents: [],
    expenses: [exp({ description: "фонарь" })],
    inbox: [],
  };
  it("знаходить фуру за цифрами і кириличним номером", () => {
    expect(search("3031", data)[0].href).toBe("/fleet/v1");
    expect(search("вс3031", data)[0].kind).toBe("vehicle");
  });
  it("знаходить водія за прізвищем і витрати його фури", () => {
    const hits = search("петренко", data);
    expect(hits[0]).toMatchObject({ kind: "driver", href: "/drivers/d1" });
  });
});
