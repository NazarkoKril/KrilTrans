import { describe, expect, it } from "vitest";
import { autoReady, findVehicle, inboxStatus, toInboxItems } from "./inbox";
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
