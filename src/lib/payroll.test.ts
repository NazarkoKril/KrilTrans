import { describe, expect, it } from "vitest";
import { balance, crewOnDate, DEFAULT_PAY_TEMPLATES, draftPayslip, driverKm, payTerms, screenKm, signedAmount } from "./payroll";
import type { Act, ActLineRow, Driver, Handover, KmReport, LedgerEntry, Vehicle } from "./types";

const v = { id: "v1", current_driver_id: "d2", second_driver_id: null } as Vehicle;
const act = { id: "a1", vehicle_id: "v1", status: "confirmed", period_from: "2026-12-01", period_to: "2026-12-05" } as Act;
const line = (n: number, date: string, qty: number): ActLineRow => ({ id: `l${n}`, act_id: "a1", n, route: `R${n}`, qty, price: 22, amount: qty * 22, kind: "km", date_from: date, date_to: date });
const lines = [line(1, "2026-12-01", 400), line(2, "2026-12-03", 300), line(3, "2026-12-05", 200)];
// До 03.12 на фурі був d1, з 03.12 — d2 разом з d3.
const handovers = [
  { id: "h0", vehicle_id: "v1", handed_on: "2026-11-01", to_driver_ids: ["d1"] },
  { id: "h1", vehicle_id: "v1", handed_on: "2026-12-03", to_driver_ids: ["d2", "d3"] },
] as Handover[];
const entry = (p: Partial<LedgerEntry>): LedgerEntry => ({
  id: Math.random().toString(36), driver_id: "d1", vehicle_id: "v1", on_date: "2026-12-10", kind: "bonus", amount: 0, currency: "UAH",
  description: null, status: "approved", payer: null, receipt_path: null, expense_id: null, source: "admin", created_by: null,
  created_at: "", decided_by: null, decided_at: null, reject_reason: null, ...p,
});
const data = (ledger: LedgerEntry[]) => ({ ledger, acts: [act], actLines: lines, allVehicles: [v], handovers });

describe("км водія з актів", () => {
  it("рахує км тому, хто був на фурі, а екіпажу з двох — навпіл", () => {
    expect(crewOnDate(v, handovers, "2026-12-02")).toEqual(["d1"]);
    expect(driverKm("d1", "2026-12", data([])).km).toBe(400);
    expect(driverKm("d2", "2026-12", data([])).km).toBe(250);
    expect(driverKm("d3", "2026-12", data([])).km).toBe(250);
  });
});

describe("рахунок водія", () => {
  it("знак залежить від виду запису", () => {
    expect(signedAmount("advance", 500)).toBe(-500);
    expect(signedAmount("bonus", -600)).toBe(600);
    expect(signedAmount("correction", -50)).toBe(-50);
  });
  it("рахує баланс лише із затверджених і не за свій рахунок", () => {
    const l = [
      entry({ kind: "reimburse", amount: 600, payer: "company" }),
      entry({ kind: "reimburse", amount: 900, payer: "driver" }),
      entry({ kind: "reimburse", amount: 300, status: "pending" }),
      entry({ kind: "advance", amount: -2000 }),
    ];
    expect(balance(l, "d1")).toBe(-1400);
  });
  it("розрахунковий лист: борг з минулого місяця + км + плюси й мінуси", () => {
    const driver = { id: "d1", km_rate: 2.5 } as Driver;
    const l = [
      entry({ kind: "deduction", amount: -1700, on_date: "2026-11-20" }), // борг з листопада
      entry({ kind: "reimburse", amount: 600, payer: "company" }),
      entry({ kind: "advance", amount: -500 }),
      entry({ kind: "bonus", amount: 300, status: "pending" }),
    ];
    const p = draftPayslip(driver, "2026-12", data(l));
    expect(p).toMatchObject({ opening: -1700, km: 400, km_pay: 1000, plus: 1600, minus: -500, closing: -600, pending: 1 });
  });
});

describe("компенсація і км зі скрінів", () => {
  it("компенсоване одразу не додається до виплати", () => {
    const l = [entry({ kind: "reimburse", amount: 600, payer: "company", compensated_at: "2026-12-10T10:00:00Z" }), entry({ kind: "reimburse", amount: 400, payer: "company" })];
    expect(balance(l, "d1")).toBe(400);
  });
  it("затверджений скрін замінює км з актів, кожен водій — свій", () => {
    const driver = { id: "d2", km_rate: 2 } as Driver;
    const report = (p: Partial<KmReport>): KmReport => ({ id: "k", driver_id: "d2", vehicle_id: "v1", month: "2026-12", km: 1000, screenshot_path: null, note: null, status: "approved", created_at: "", decided_by: null, decided_at: null, ...p });
    expect(screenKm([report({}), report({ id: "k2", km: 500 }), report({ id: "k3", status: "pending" })], "d2", "2026-12")).toBe(1500);
    const withScreens = draftPayslip(driver, "2026-12", { ...data([]), kmReports: [report({})] });
    expect(withScreens).toMatchObject({ km: 1000, km_pay: 2000, km_source: "screens" });
    expect(draftPayslip(driver, "2026-12", { ...data([]), kmReports: [report({ status: "pending" })] })).toMatchObject({ km: 250, km_source: "acts", pending: 1 });
  });
});

describe("шаблони зарплати", () => {
  const tpl = DEFAULT_PAY_TEMPLATES;
  const rep = (p: Partial<KmReport>): KmReport => ({ id: Math.random().toString(36), driver_id: "d1", vehicle_id: "v1", month: "2026-12", km: 10_000, screenshot_path: "s.jpg", note: null, status: "approved", created_at: "", decided_by: null, decided_at: null, ...p });
  const drv = (p: Partial<Driver>) => ({ id: "d1", full_name: "Тест", ...p }) as Driver;

  it("НП: км × 6,5 мінус те, що виплатила пошта", () => {
    const p = draftPayslip(drv({ pay_template_id: "np" }), "2026-12", { ...data([]), kmReports: [rep({ np_paid: 20_000 })], payTemplates: tpl });
    expect(p.km_pay).toBe(65_000);
    expect(p.np_paid).toBe(20_000);
    expect(p.net_pay).toBe(45_000);
    expect(p.closing).toBe(45_000);
  });

  it("не від НП: км × 7 мінус 15 500 за місяць; без км — без відрахування", () => {
    const p = draftPayslip(drv({ pay_template_id: "other" }), "2026-12", { ...data([]), kmReports: [rep({})], payTemplates: tpl });
    expect(p.closing).toBe(70_000 - 15_500);
    const idle = draftPayslip(drv({ id: "d9", pay_template_id: "other" }), "2026-12", { ...data([]), payTemplates: tpl });
    expect(idle.deduction).toBe(0);
  });

  it("своє бронювання: просто ставка; своя ставка водія важливіша за шаблон", () => {
    expect(draftPayslip(drv({ pay_template_id: "own" }), "2026-12", { ...data([]), kmReports: [rep({})], payTemplates: tpl }).closing).toBe(75_000);
    const t = payTerms(drv({ pay_template_id: "own", km_rate: 8 }), tpl);
    expect(t.rate).toBe(8);
    expect(t.custom).toBe(true);
  });

  it("без шаблону — як раніше, ставка водія", () => {
    expect(payTerms(drv({ km_rate: 2.5 }), tpl)).toMatchObject({ rate: 2.5, deduction: 0, npOffset: false });
  });
});
