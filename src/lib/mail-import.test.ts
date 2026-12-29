import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Store, Tables } from "./store";
import type { Vehicle } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("./store", () => ({}));
let reply: () => Promise<unknown> = async () => null;
const extract = { mockResolvedValue: (v: unknown) => { reply = async () => v; }, mockReset: () => { reply = async () => null; } };
vi.mock("./ai", () => ({ aiConfigured: () => true, extractFromMail: () => reply() }));

const { processMail } = await import("./mail-import");

function fakeStore(vehicles: Partial<Vehicle>[]): Store & { db: Record<string, unknown[]> } {
  const db: Record<string, unknown[]> = { vehicles, inbox: [], expenses: [], acts: [], act_lines: [], km_rates: [], income: [] };
  return {
    mode: "demo",
    db,
    async all(t) { return (db[t] ?? []).map((r) => ({ ...(r as object) })) as never; },
    async insert(t, row) { const full = { id: `${t}-${(db[t] ??= []).length + 1}`, ...row }; db[t].push(full); return full as never; },
    async update(t, id, patch) { const r = (db[t] as { id: string }[]).find((x) => x.id === id); if (r) Object.assign(r, patch); },
    async remove(t, id) { db[t] = (db[t] ?? []).filter((r) => (r as { id: string }).id !== id); },
    async uploadFile() { return null; },
    async fileUrl() { return null; },
    async moveVehicle() {},
  } as Store & { db: Record<string, unknown[]> };
}

const fleet = [
  { id: "v1", plate: "BC 3031 HI", kind: "truck", direction_id: "np" },
  { id: "v2", plate: "AA 4417 KX", kind: "truck", direction_id: "np" },
] as Partial<Vehicle>[];
const pdf = { fileName: "rahunok.pdf", mimeType: "application/pdf", contentBase64: "JVBERi0xLjQK" };

describe("лист з чеком", () => {
  beforeEach(() => extract.mockReset());

  it("чек з номером записується до фури сам", async () => {
    extract.mockResolvedValue({
      kind: "receipt", supplier: "СТО Трак-Сервіс", summary: "Ремонт КПП",
      items: [{ plate: "ВС3031НІ", description: "Ремонт КПП", category: "repair", amount: 12000, currency: "UAH", date: "2026-12-06" }],
    });
    const store = fakeStore(fleet);
    const r = await processMail(store, { messageId: "a", subject: "Рахунок", attachments: [pdf] });
    expect(r.status).toBe("done");
    const exp = store.db.expenses as Tables["expenses"][];
    expect(exp).toHaveLength(1);
    expect(exp[0]).toMatchObject({ vehicle_id: "v1", amount: 12000, category: "repair", source: "email", description: "СТО Трак-Сервіс: Ремонт КПП" });
  });

  it("таблиця на кілька фур: відомі номери записуються, невідомий чекає", async () => {
    extract.mockResolvedValue({
      kind: "table", supplier: "ОККО", summary: "Паливні картки",
      items: [
        { plate: "AA4417KX", description: "408 л", category: "fuel", amount: 21436.8, currency: "UAH", date: "2026-12-10" },
        { plate: "AA9999XX", description: "120 л", category: "fuel", amount: 6300, currency: "UAH", date: "2026-12-10" },
      ],
    });
    const store = fakeStore(fleet);
    const r = await processMail(store, { messageId: "b", attachments: [{ ...pdf, fileName: "okko.pdf" }] });
    expect(r.status).toBe("review");
    expect((store.db.expenses as Tables["expenses"][]).map((e) => e.vehicle_id)).toEqual(["v2"]);
  });

  it("помилка ШІ не губить лист", async () => {
    reply = async () => { throw new Error("мережа"); };
    const store = fakeStore(fleet);
    const r = await processMail(store, { messageId: "c", attachments: [pdf] });
    expect(r.status).toBe("review");
    expect(r.status !== "skipped" && r.mail.note).toMatch(/мережа/);
  });
});
