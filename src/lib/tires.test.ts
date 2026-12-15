import { describe, expect, it } from "vitest";
import { openProblem, tireKm, wheelPositions, wheelState } from "./tires";
import type { Tire, TireEvent, Vehicle } from "./types";

describe("шини", () => {
  it("БДФ 6×2 має 8 коліс, причіп на 2 осі зі спареними — 8", () => {
    expect(wheelPositions({ kind: "truck", axles: null } as Vehicle).map((p) => p.code)).toEqual(["1L", "1R", "2LO", "2LI", "2RO", "2RI", "3L", "3R"]);
    expect(wheelPositions({ kind: "trailer", axles: 2 } as Vehicle)).toHaveLength(4);
    expect(wheelPositions({ kind: "trailer", axles: 2, tire_layout: [2, 2] } as Vehicle)).toHaveLength(8);
    expect(wheelPositions({ kind: "trailer", axles: 2, tire_layout: [1, 1] } as Vehicle)).toHaveLength(4);
  });
  it("рахує пробіг шини за одометром", () => {
    const t = { status: "on", installed_km: 400_000, km_before: 15_000 } as Tire;
    expect(tireKm(t, { odometer_km: 432_500 })).toBe(47_500);
  });
  it("пробите колесо лишається проблемою до ремонту", () => {
    const ev = (kind: TireEvent["kind"], date: string) => ({ id: kind, vehicle_id: "v", position: "2RO", kind, date, created_at: date } as TireEvent);
    const punct = [ev("puncture", "2026-12-10")];
    expect(openProblem(punct, "v", "2RO")?.kind).toBe("puncture");
    expect(openProblem([...punct, ev("repair", "2026-12-11")], "v", "2RO")).toBeNull();
    expect(wheelState({ tread_mm: 4 } as Tire, null)).toBe("worn");
  });
});
