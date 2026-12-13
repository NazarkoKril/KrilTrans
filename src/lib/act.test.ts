import { describe, expect, it } from "vitest";
import { actKm, actSum, checkAct, normalizePlate, parseAct, toIsoDate, toNumber } from "./act";
import { ACT_ROWS } from "./__fixtures__/act-sample";

describe("акт наданих послуг", () => {
  const act = parseAct(ACT_ROWS);

  it("бере шапку акту", () => {
    expect(act.plate).toBe("BC9731TP");
    expect(act.contract).toBe("573-НТ-П");
    expect(act.contract_date).toBe("2026-09-01");
    expect(act.period_from).toBe("2026-12-01");
    expect(act.period_to).toBe("2026-12-05");
    expect(act.car).toBe("DAF XF 480 FAR");
    expect(act.customer).toContain("НЕО-ТРАНС");
  });

  it("читає всі 15 рядків і підсумки", () => {
    expect(act.lines).toHaveLength(15);
    expect(act.lines[13]).toMatchObject({ route: "Київ - Львів", qty: 587, date_from: "2026-12-04", date_to: "2026-12-05", amount: 12914 });
    expect(act.total).toBe(59207.68);
    expect(act.total_qty).toBe(2656.44);
    expect(actSum(act)).toBe(59207.68);
  });

  it("відділяє кілометри від окремих послуг (рядок по 405 грн)", () => {
    expect(act.lines.filter((l) => l.kind === "service").map((l) => l.n)).toEqual([6]);
    expect(actKm(act)).toBe(2654.44);
  });

  it("акт без зауважень, якщо фура є і ставка збігається", () => {
    expect(checkAct(act, { vehicleFound: true, rate: 22, duplicate: false })).toEqual([]);
  });

  it("помічає невідому фуру, іншу ставку, дубль і неправильну суму", () => {
    const broken = { ...act, total: 59000 };
    const issues = checkAct(broken, { vehicleFound: false, rate: 42, duplicate: true });
    expect(issues.join("\n")).toMatch(/немає в автопарку/);
    expect(issues.join("\n")).toMatch(/Ціна за км в акті 22/);
    expect(issues.join("\n")).toMatch(/уже завантажено/);
    expect(issues.join("\n")).toMatch(/не дорівнює/);
  });

  it("попереджає про перетин періодів з іншим актом", () => {
    expect(checkAct(act, { vehicleFound: true, rate: 22, duplicate: false, overlaps: ["01.12–07.12"] })[0]).toMatch(/перетинається/);
  });

  it("номер з кирилицею й пробілами дорівнює латинському", () => {
    expect(normalizePlate("ВС 9731 ТР")).toBe(normalizePlate("BC9731TP"));
  });

  it("числа й дати в різних записах", () => {
    expect(toNumber("8 228,00")).toBe(8228);
    expect(toNumber("7313.68")).toBe(7313.68);
    expect(toIsoDate(new Date(Date.UTC(2026, 11, 4)))).toBe("2026-12-04");
    expect(toIsoDate(46360)).toBe("2026-12-04");
  });
});
