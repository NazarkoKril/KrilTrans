import { describe, expect, it } from "vitest";
import { autoReady, findVehicle, inboxStatus, itemsTotal, planSplit, splitItem, stockQty, toInboxItems } from "./inbox";
import type { Vehicle } from "./types";

const v = (id: string, plate: string, kind: Vehicle["kind"] = "truck") => ({ id, plate, kind }) as Vehicle;
const fleet = [v("v1", "BC 3031 HI"), v("v2", "AA 4417 KX"), v("t1", "BC 1100 XT", "trailer")];

describe("вхідні листи", () => {
  it("знаходить фуру чи причіп за номером у будь-якому записі", () => {
    expect(findVehicle("ВС3031НІ", fleet)?.id).toBe("v1");
    expect(findVehicle("вс 1100 хт", fleet)?.id).toBe("t1");
    expect(findVehicle("3031", fleet)).toBeUndefined();
    expect(findVehicle(null, fleet)).toBeUndefined();
  });

  it("чек з номером готовий до запису, без номера — ні", () => {
    const items = toInboxItems(
      [
        { plate: "ВС 3031 НІ", description: "Ремонт КПП", category: "repair", amount: 12000, currency: "грн", date: "2026-12-06" },
        { plate: null, description: "Фільтри", category: "parts", amount: 2450.5, currency: "UAH", date: "2026-12-07" },
        { plate: "AA4417KX", description: "Шина", category: "tires", amount: null, currency: "UAH", date: "06.12.2026" },
      ],
      fleet,
    );
    expect(items.map(autoReady)).toEqual([true, false, false]);
    expect(items[0]).toMatchObject({ vehicle_id: "v1", currency: "UAH" });
    expect(items[2].spent_on).toBeNull();
  });

  it("статус листа", () => {
    expect(inboxStatus({ kind: "other", items: [], act_ids: [], note: null })).toBe("ignored");
    expect(inboxStatus({ kind: "act", items: [], act_ids: ["a"], note: null })).toBe("done");
    expect(inboxStatus({ kind: "unknown", items: [], act_ids: [], note: "ШІ не налаштовано" })).toBe("review");
  });
});

describe("розподіл рахунку по машинах", () => {
  const base = (over: Partial<import("./types").InboxItem>) => ({
    plate: null, vehicle_id: "v1", description: "Фільтр", category: "parts" as const, amount: 1000, currency: "UAH", spent_on: "2026-12-10", expense_id: "e1", ...over,
  });
  const row = (over: Partial<import("./inbox").SplitRow>) => ({ vehicle_id: "v1", amount: 1000, category: "parts" as const, description: "Фільтр", ...over });

  it("переносить записане на іншу машину, прибирає, записує нове", () => {
    const items = [base({}), base({ expense_id: "e2" }), base({ expense_id: null, vehicle_id: null }), base({ expense_id: "e4" })];
    const plan = planSplit(items, [row({ vehicle_id: "v2" }), row({ vehicle_id: null }), row({ vehicle_id: "v3" }), row({})]);
    expect(plan.map((p) => p.op)).toEqual(["update", "remove", "create", "keep"]);
    expect(plan[0]).toMatchObject({ moved: true });
  });

  it("ділить позицію навпіл без втрати копійок", () => {
    const parts = splitItem([base({ amount: 1000.05 })], 0);
    expect(parts.map((p) => p.amount)).toEqual([500.03, 500.02]);
    expect(parts[1].expense_id).toBeNull();
    expect(itemsTotal(parts)).toBe(1000.05);
  });
});

describe("stockQty", () => {
  it("знаходить кількість у назві позиції", () => {
    expect(stockQty("Шина Michelin 315/70 R22.5 — 4 шт")).toBe(4);
    expect(stockQty("Фільтр × 2")).toBe(2);
    expect(stockQty("Масло 20 л")).toBe(20);
    expect(stockQty("Патрубок інтеркулера")).toBe(1);
  });
});
