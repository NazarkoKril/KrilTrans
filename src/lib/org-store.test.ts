import { describe, expect, it, vi } from "vitest";
import { buildDemoData } from "./demo-data";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
const { orgOf, orgStore, sandboxStore } = await import("./store");

describe("кабінет партнера", () => {
  const partner = "partner-demo";

  it("показує лише рядки свого кабінету, а нашій фірмі — лише наші", async () => {
    const base = sandboxStore();
    for (const t of ["vehicles", "drivers", "documents", "expenses", "income", "acts", "inbox", "tires", "parts", "problems", "driver_ledger", "tg_links", "calendar_events"] as const) {
      const all = await base.all(t);
      const his = await orgStore(base, partner).all(t);
      const ours = await orgStore(base, "main").all(t);
      expect(his.every((r) => orgOf(r) === partner), t).toBe(true);
      expect(his.length + ours.length, t).toBe(all.length);
    }
    expect(await orgStore(base, partner).all("vehicles")).toHaveLength(buildDemoData().vehicles.filter((v) => v.owner_id === partner).length);
  });

  it("новий запис партнера одразу в його кабінеті", async () => {
    const base = sandboxStore();
    const row = await orgStore(base, partner).insert("parts", { name: "Фільтр", qty: 1, unit: "шт" } as never);
    expect(orgOf(row)).toBe(partner);
    expect((await orgStore(base, "main").all("parts")).some((p) => p.id === row.id)).toBe(false);
  });

  it("з сервісним ключем не дає змінити чужий запис", async () => {
    const base = sandboxStore();
    const foreign = (await orgStore(base, "main").all("vehicles"))[0];
    const store = orgStore(base, partner, true);
    await expect(store.update("vehicles", foreign.id, { notes: "x" })).rejects.toThrow();
    await expect(store.remove("vehicles", foreign.id)).rejects.toThrow();
  });

  it("перенесена фура зникає з одного кабінету й з'являється в іншому", async () => {
    const base = sandboxStore();
    const truck = (await orgStore(base, "main").all("vehicles")).find((v) => v.kind === "truck" && v.trailer_id && v.current_driver_id)!;
    const spent = (await base.all("expenses")).filter((e) => e.vehicle_id === truck.id).length;
    await base.moveVehicle({ vehicle: truck.id, owner: partner, trailer: true, drivers: true, history: false });
    const his = await orgStore(base, partner).all("vehicles");
    expect(his.some((v) => v.id === truck.id) && his.some((v) => v.id === truck.trailer_id)).toBe(true);
    expect((await orgStore(base, partner).all("drivers")).some((x) => x.id === truck.current_driver_id)).toBe(true);
    expect((await orgStore(base, "main").all("expenses")).filter((e) => e.vehicle_id === truck.id)).toHaveLength(spent);
  });
});
