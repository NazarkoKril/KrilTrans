import { describe, expect, it } from "vitest";
import { applyNote, matchDriver, openProblemsByUnit, parseUploadNote, phoneKey, problemUnits, unitsOfDriver } from "./problems";
import type { Driver, InboxItem, Vehicle, VehicleProblem } from "./types";

const veh = (id: string, plate: string, kind: "truck" | "trailer" = "truck", extra: Partial<Vehicle> = {}) =>
  ({ id, plate, kind, trailer_id: null, current_driver_id: null, second_driver_id: null, ...extra }) as Vehicle;
const vehicles = [veh("a", "BC 3031 XT", "truck", { trailer_id: "t", current_driver_id: "d1" }), veh("b", "BC 9091 XT"), veh("t", "BC 1100 XT", "trailer")];

describe("проблеми", () => {
  const p = (scope: VehicleProblem["scope"], status: VehicleProblem["status"] = "open") =>
    ({ id: scope, scope, vehicle_id: "a", trailer_id: "t", status }) as VehicleProblem;
  it("фура, причіп чи вся зчепка", () => {
    expect(problemUnits(p("truck"))).toEqual(["a"]);
    expect(problemUnits(p("trailer"))).toEqual(["t"]);
    expect(problemUnits(p("set"))).toEqual(["a", "t"]);
  });
  it("вирішені не фарбують", () => {
    const m = openProblemsByUnit([p("trailer"), p("truck", "resolved")]);
    expect(m.has("a")).toBe(false);
    expect(m.get("t")?.length).toBe(1);
  });
  it("машини водія", () => {
    expect(unitsOfDriver(vehicles, "d1").ids).toEqual(["a", "t"]);
    expect(unitsOfDriver(vehicles, "nobody").ids).toEqual([]);
  });
});

describe("перший вхід водія", () => {
  const drivers = [
    { id: "d1", full_name: "Петренко Олег Іванович", phone: "+380 67 123 45 67", status: "working" },
    { id: "d2", full_name: "Кушнір Денис", phone: "0501112233", status: "inactive" },
  ] as Driver[];
  it("телефон у будь-якому вигляді", () => {
    expect(phoneKey("067-123-45-67")).toBe(phoneKey("+380671234567"));
    expect(phoneKey("123")).toBeNull();
  });
  it("знаходить за телефоном і прізвищем", () => {
    expect(matchDriver(drivers, "олег петренко", "0671234567").driver?.id).toBe("d1");
    expect(matchDriver(drivers, "Іваненко", "0671234567").reason).toBe("name");
    expect(matchDriver(drivers, "Петренко", "0991234567").reason).toBe("not_found");
    expect(matchDriver(drivers, "Кушнір", "0501112233").reason).toBe("not_found");
  });
});

describe("примітка «що куди»", () => {
  it("ділить по номерах", () => {
    const s = parseUploadNote("автономка ад блю коробка болти - фура 3031, гайки форсунки 9091", vehicles);
    expect(s.map((x) => x.vehicle_id)).toEqual(["a", "b"]);
    expect(s[0].keywords).toContain("автон");
    expect(s[1].keywords).toContain("форсу");
  });
  it("суми з примітки", () => {
    const s = parseUploadNote("автономка 4500 3031; гайки 800 9091", vehicles);
    expect(s.map((x) => x.amount)).toEqual([4500, 800]);
  });
  it("розносить рядки рахунку", () => {
    const item = (description: string): InboxItem => ({ plate: null, vehicle_id: null, description, category: "parts", amount: 1, currency: "UAH", spent_on: null, expense_id: null });
    const s = parseUploadNote("автономка ад блю коробка болти - фура 3031, гайки форсунки 9091", vehicles);
    const out = applyNote([item("Болт М12"), item("Гайка форсунки"), item("Автономка Webasto"), item("Щось інше")], s);
    expect(out.map((i) => i.vehicle_id)).toEqual(["a", "b", "a", null]);
  });
});
