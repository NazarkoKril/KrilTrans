import { describe, expect, it } from "vitest";
import { guessCategory, parseAmountLine, parseDate, parseKm, parseLine, parsePeriod } from "./parse";
import type { Driver, Vehicle } from "../types";

const v = (id: string, plate: string) => ({ id, plate, kind: "truck" }) as Vehicle;
const vehicles = [v("v1", "BC 3031 HI"), v("v2", "AA 1576 TP"), v("v3", "AA 4417 KX"), v("v4", "BC 4417 XT")];
const dr = (id: string, full_name: string) => ({ id, full_name }) as Driver;
const drivers = [dr("d1", "Петренко Іван"), dr("d2", "Гнатюк Богдан"), dr("d3", "Коваль Іван")];

describe("parseLine", () => {
  it("сервіс: опис, фура, сума", () => {
    const p = parseLine("автономка 3031 4500", vehicles, drivers);
    expect(p.vehicles.map((x) => x.id)).toEqual(["v1"]);
    expect(p.amount).toBe(4500);
    expect(p.description).toBe("автономка");
    expect(p.driver).toBeNull();
  });
  it("витрата з водієм", () => {
    const p = parseLine("фонарь 3031 Петренко 800", vehicles, drivers);
    expect(p.driver?.id).toBe("d1");
    expect(p.amount).toBe(800);
    expect(p.description).toBe("фонарь");
  });
  it("прізвище в іншому відмінку і сума з пробілом", () => {
    const p = parseLine("ремонт дзеркала 1576 Петренку 2 400 грн", vehicles, drivers);
    expect(p.driver?.id).toBe("d1");
    expect(p.amount).toBe(2400);
    expect(p.description).toBe("ремонт дзеркала");
  });
  it("дві фури з однаковими цифрами — обидві на вибір", () => {
    expect(parseLine("мийка 4417 600", vehicles, drivers).vehicles).toHaveLength(2);
  });
  it("без суми", () => {
    const p = parseLine("автономка 3031", vehicles, drivers);
    expect(p.amount).toBeNull();
  });
  it("4 цифри, яких немає серед машин, — це сума", () => {
    const p = parseLine("мийка 3000", vehicles, drivers);
    expect(p.vehicles).toHaveLength(0);
    expect(p.amount).toBe(3000);
  });
  it("коротке ім'я не плутається з водієм", () => {
    expect(parseLine("лампа H7 3031 300", vehicles, drivers).driver).toBeNull();
  });
});

describe("дрібні розбори", () => {
  it("категорія", () => {
    expect(guessCategory("автономка")).toBe("repair");
    expect(guessCategory("фонарь")).toBe("parts");
    expect(guessCategory("мийка")).toBe("tolls");
    expect(guessCategory("штраф поліція")).toBe("fines");
    expect(guessCategory("щось")).toBe("other");
  });
  it("сума і опис", () => {
    expect(parseAmountLine("600 мийка")).toEqual({ amount: 600, description: "мийка" });
    expect(parseAmountLine("лампа фари 1 250 грн")).toEqual({ amount: 1250, description: "лампа фари" });
    expect(parseAmountLine("мийка").amount).toBeNull();
  });
  it("пробіг", () => {
    expect(parseKm("615 170")).toBe(615170);
    expect(parseKm("615170 км")).toBe(615170);
    expect(parseKm("багато")).toBeNull();
  });
  it("дати й період", () => {
    expect(parseDate("28.12", "2026-12-16")).toBe("2026-12-28");
    expect(parseDate("5.01", "2026-12-16")).toBe("2027-01-05");
    expect(parseDate("31.13", "2026-12-16")).toBeNull();
    expect(parsePeriod("1.12–15.12", "2026-12-16")).toEqual({ from: "2026-12-01", to: "2026-12-15" });
    expect(parsePeriod("з 28.12 по 5.01", "2026-12-16")).toEqual({ from: "2026-12-28", to: "2027-01-05" });
    expect(parsePeriod("15.12-1.12.26", "2026-12-16")).toBeNull();
  });
});
