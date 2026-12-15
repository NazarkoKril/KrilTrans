import { describe, expect, it } from "vitest";
import { findByPlateOrVin, orderMismatch, orderToExpenses, type CarbookOrder } from "./carbook";
import type { Vehicle } from "../types";

const v = { id: "v1", plate: "BC 3031 HI", vin: "XLRTE47MS0E612518", direction_id: "np" } as Vehicle;
const order: CarbookOrder = {
  id: "cb-77",
  number: "1234",
  date: "2026-12-10",
  plate: "ВС3031НІ",
  odometer_km: 412_800,
  station: "Трак-Сервіс Рівне",
  services: [{ name: "Заміна колодок", amount: 1800 }],
  parts: [
    { name: "Колодки гальмівні", brand: "Knorr", code: "K012", qty: 2, amount: 6400 },
    { name: "Шина 315/70 R22.5", amount: 14_500 },
  ],
  total: 22_700,
  paid: false,
};

describe("Carbook", () => {
  it("знаходить фуру за кириличним номером або VIN", () => {
    expect(findByPlateOrVin(order, [v])?.id).toBe("v1");
    expect(findByPlateOrVin({ plate: "XX0000XX", vin: "xlrte47ms0e612518" }, [v])?.id).toBe("v1");
  });
  it("кожна робота і запчастина — окремий рядок з номером наряду", () => {
    const rows = orderToExpenses(order, v);
    expect(rows.map((r) => [r.category, r.amount, r.description])).toEqual([
      ["repair", 1800, "Carbook №1234: Заміна колодок"],
      ["parts", 6400, "Carbook №1234: Колодки гальмівні Knorr (K012) ×2"],
      ["tires", 14_500, "Carbook №1234: Шина 315/70 R22.5"],
    ]);
    expect(rows.every((r) => r.unpaid && r.external_id === "cb-77" && r.supplier === "Трак-Сервіс Рівне")).toBe(true);
  });
  it("попереджає, якщо сума рядків не дорівнює «Разом»", () => {
    expect(orderMismatch(order)).toBeNull();
    expect(orderMismatch({ ...order, total: 23_000 })).toBe(300);
  });
});
