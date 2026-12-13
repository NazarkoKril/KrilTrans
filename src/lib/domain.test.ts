import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  expiryState,
  matches,
  rateOn,
  remindersDue,
  revenueFor,
  serviceQueue,
  todayKyiv,
  vehicleName,
} from "./domain";
import type { DocumentRecord, Income, KmRate, Vehicle } from "./types";

const doc = (id: string, expires_on: string | null, archived = false): DocumentRecord => ({
  id,
  owner_type: "vehicle",
  vehicle_id: "v1",
  driver_id: null,
  doc_type: "ОСЦПВ",
  number: null,
  issued_on: null,
  expires_on,
  file_path: null,
  notes: null,
  archived_at: archived ? "2026-01-01T00:00:00Z" : null,
});

describe("dates", () => {
  it("counts days across months", () => {
    expect(daysBetween("2026-12-25", "2027-01-08")).toBe(14);
    expect(addDays("2026-12-25", 14)).toBe("2027-01-08");
  });
  it("uses Kyiv time for today", () => {
    // 23:30 UTC 31 грудня — у Києві вже 1 січня
    expect(todayKyiv(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
});

describe("expiryState", () => {
  const today = "2026-12-11";
  it.each([
    [null, "none"],
    ["2026-12-10", "expired"],
    ["2026-12-18", "week"],
    ["2026-12-25", "soon"],
    ["2026-12-26", "ok"],
  ] as const)("%s → %s", (date, state) => {
    expect(expiryState(date, today)).toBe(state);
  });
});

describe("remindersDue", () => {
  const today = "2026-12-11";
  it("sends 14-day reminder once", () => {
    const docs = [doc("a", "2026-12-25")];
    expect(remindersDue(docs, [], today).map((r) => r.stage)).toEqual([14]);
    expect(remindersDue(docs, [{ document_id: "a", stage: 14 }], today)).toEqual([]);
  });
  it("sends 7-day reminder after the 14-day one", () => {
    const docs = [doc("a", "2026-12-17")];
    const due = remindersDue(docs, [{ document_id: "a", stage: 14 }], today);
    expect(due.map((r) => r.stage)).toEqual([7]);
  });
  it("catches up after a missed day", () => {
    // 13 днів лишилось, а нагадування за 14 ще не надсилали
    expect(remindersDue([doc("a", "2026-12-24")], [], today)[0].stage).toBe(14);
  });
  it("reports expired documents and skips archived or undated", () => {
    const docs = [doc("a", "2026-12-01"), doc("b", "2026-12-12", true), doc("c", null)];
    const due = remindersDue(docs, [{ document_id: "a", stage: 7 }], today);
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ stage: 0, daysLeft: -10 });
  });
  it("ignores far-off documents", () => {
    expect(remindersDue([doc("a", "2027-03-01")], [], today)).toEqual([]);
  });
});

describe("rates and revenue", () => {
  const rates: KmRate[] = [
    { id: "1", direction_id: "np", vehicle_id: null, rate_per_km: 40, currency: "UAH", valid_from: "2026-01-01" },
    { id: "2", direction_id: "np", vehicle_id: null, rate_per_km: 45, currency: "UAH", valid_from: "2026-11-01" },
    { id: "3", direction_id: "np", vehicle_id: "v2", rate_per_km: 50, currency: "UAH", valid_from: "2026-01-01" },
  ];
  it("uses the rate valid on the date", () => {
    expect(rateOn(rates, "np", "v1", "2026-10-31")?.rate_per_km).toBe(40);
    expect(rateOn(rates, "np", "v1", "2026-11-01")?.rate_per_km).toBe(45);
  });
  it("prefers a vehicle-specific rate", () => {
    expect(rateOn(rates, "np", "v2", "2026-11-15")?.rate_per_km).toBe(50);
  });
  it("uses the reported amount, else km × rate at period end", () => {
    const inc = (over: Partial<Income>): Income => ({
      id: "x", direction_id: "np", vehicle_id: "v1", period_from: "2026-10-26", period_to: "2026-10-31",
      km: 100, amount: null, source: "manual", note: null, ...over,
    });
    expect(revenueFor([inc({}), inc({ period_to: "2026-11-02" })], rates)).toBe(8500);
    expect(revenueFor([inc({ amount: 5000 })], rates)).toBe(5000);
  });
});

describe("serviceQueue", () => {
  const v = (id: string, odo: number, next: number, kind: Vehicle["kind"] = "truck") =>
    ({ id, plate: id, alias: null, kind, odometer_km: odo, next_service_km: next }) as Vehicle;
  it("sorts by the fewest km left and skips trailers and far ones", () => {
    const q = serviceQueue([v("a", 0, 1320), v("b", 0, 300), v("c", 0, 960), v("d", 0, 5000), v("t", 0, 10, "trailer")]);
    expect(q.map((x) => x.vehicle.id)).toEqual(["b", "c", "a"]);
  });
  it("shows alias in brackets", () => {
    expect(vehicleName({ plate: "BC 3031 HI", alias: "Біла" })).toBe("BC 3031 HI (Біла)");
  });
});

describe("matches", () => {
  it("finds a plate by its short number", () => {
    expect(matches(["BC 3031 HI"], "3031")).toBe(true);
    expect(matches(["BC 3031 HI"], "bc3031")).toBe(true);
    expect(matches(["BC 3031 HI"], "4040")).toBe(false);
  });
});
