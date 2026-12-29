import { describe, expect, it } from "vitest";
import { applyTable, configFromQuery, configToQuery, customKey, PRESETS, toSheet, type TableConfig, type TableSet } from "./table-config";

const set: TableSet = {
  id: "money",
  cols: [
    { key: "truck", label: "Фура", group: "a" },
    { key: "owner", label: "Власник", group: "a", pick: true },
    { key: "sum", label: "Сума", group: "a", type: "money", sum: true },
  ],
  rows: [
    { id: "1", cur: "₴", v: { truck: "B", owner: "Назар", sum: 10 } },
    { id: "2", cur: "€", v: { truck: "A", owner: "Марян", sum: 5 } },
    { id: "3", cur: "₴", v: { truck: "C", owner: null, sum: null } },
    { id: "4", cur: "₴", v: { truck: "D", owner: "Назар", sum: 2.5 } },
  ],
};
const cfg: TableConfig = { preset: "money", set: "money", title: "Т/1", cols: ["truck", "sum"], sort: "", desc: false, group: "", only: {}, hide: [], sign: "" };
const ids = (c: Partial<TableConfig>) => applyTable(set, { ...cfg, ...c }).blocks.flatMap((b) => b.rows.map((r) => r.id));

describe("конструктор таблиць", () => {
  it("сортує, а порожні завжди внизу", () => {
    expect(ids({ sort: "sum" })).toEqual(["4", "2", "1", "3"]);
    expect(ids({ sort: "sum", desc: true })).toEqual(["1", "2", "4", "3"]);
  });
  it("відбирає, ховає рядки, групує", () => {
    expect(ids({ only: { owner: ["Назар"] }, hide: ["4"] })).toEqual(["1"]);
    expect(applyTable(set, { ...cfg, group: "owner" }).blocks.map((b) => b.label)).toEqual(["Марян", "Назар", "не вказано"]);
  });
  it("не складає гривні з євро", () => {
    const v = applyTable(set, cfg);
    expect(v.cols.at(-1)?.key).toBe("cur");
    expect(v.totals).toEqual([["Разом, ₴", 12.5, "₴"], ["Разом, €", 5, "€"]]);
    expect(applyTable(set, { ...cfg, only: { owner: ["Назар"] } }).cols[1].label).toBe("Сума, ₴");
  });
  it("адреса зберігає всі налаштування, і свої стовпці теж", () => {
    const full = { ...cfg, preset: "money", cols: ["truck", customKey("Підпис, дата = так")], sort: "sum", desc: true, group: "owner", only: { owner: ["Назар", "A=B, C"] }, hide: ["1", "2"], sign: "Склав, Перевірив" };
    expect(configFromQuery(new URLSearchParams(configToQuery(full)), PRESETS)).toEqual(full);
  });
  it("аркуш: групи й підсумки виділені, назва без заборонених знаків", () => {
    const s = toSheet(set, { ...cfg, group: "owner", only: { owner: ["Назар"] } });
    expect(s.name).toBe("Т 1");
    expect(s.rows).toEqual([["Назар (2)", null], ["B", 10], ["D", 2.5], ["Разом", 12.5]]);
    expect(s.strong).toEqual([0, 3]);
  });
  it("невідома заготовка чи стовпець не ламають таблицю", () => {
    expect(configFromQuery(new URLSearchParams("t=nope"), PRESETS).preset).toBe("fleet");
    expect(applyTable(set, { ...cfg, cols: ["truck", "нема"] }).cols).toHaveLength(1);
  });
});
