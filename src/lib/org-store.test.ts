import { describe, expect, it, vi } from "vitest";
import { buildDemoData } from "./demo-data";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
const { orgOf, orgStore, sandboxStore, scopeOf, scopesOf } = await import("./store");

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

  it("фури партнера ведемо як свої, поки їх не сховали; склад і пошта лишаються його", async () => {
    const base = sandboxStore();
    await orgStore(base, partner).insert("parts", { name: "Його фільтр", qty: 1, unit: "шт" } as never);
    await orgStore(base, partner).insert("expenses", { amount: 5, description: "його офіс", vehicle_id: null } as never);
    const shared = await scopeOf(base, "main");
    expect(shared).toEqual(["main", partner]);
    const ours = orgStore(base, shared);
    const truck = (await ours.all("vehicles")).find((v) => v.owner_id === partner && v.kind === "truck")!;
    expect(truck).toBeTruthy();
    const e = await ours.insert("expenses", { amount: 7, vehicle_id: truck.id } as never);
    expect(orgOf(e)).toBe(partner);
    expect((await ours.all("expenses")).some((x) => x.id === e.id)).toBe(true);
    expect((await ours.all("expenses")).some((x) => x.description === "його офіс")).toBe(false);
    expect((await ours.all("parts")).some((x) => x.name === "Його фільтр")).toBe(false);

    await base.update("owners", partner, { shared: false });
    const hidden = orgStore(base, await scopeOf(base, "main"));
    expect((await hidden.all("vehicles")).some((v) => v.owner_id === partner)).toBe(false);
    expect(await scopeOf(base, partner)).toEqual([partner]);
  });

  it("галочки власника: GPS, гроші й зарплата окремо", async () => {
    const base = sandboxStore();
    expect(await scopesOf(base, "main")).toEqual({ scope: ["main", partner], gps: ["main", partner], money: ["main"], pay: ["main"] });
    await base.update("owners", partner, { share_gps: false, share_money: true, share_pay: true });
    expect(await scopesOf(base, "main")).toEqual({ scope: ["main", partner], gps: ["main"], money: ["main", partner], pay: ["main", partner] });
    await base.update("owners", partner, { shared: false });
    expect(await scopesOf(base, "main")).toEqual({ scope: ["main"], gps: ["main"], money: ["main"], pay: ["main"] });
  });

  it("водій працює з карткою того, на чиїй він фурі", async () => {
    const { activeDriver } = await import("./domain");
    const drivers = [{ id: "a" }, { id: "g", linked_driver_id: "a" }] as never;
    const on = (id: string | null) => [{ id: "v", current_driver_id: id, second_driver_id: null }] as never;
    expect(activeDriver(drivers, on("g"), "a")?.id).toBe("g");
    expect(activeDriver(drivers, on("a"), "a")?.id).toBe("a");
    expect(activeDriver(drivers, on(null), "g")?.id).toBe("a");
  });
});
