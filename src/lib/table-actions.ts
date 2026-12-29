"use server";

import { loadAll } from "./data";
import { author, remember, savedItems } from "./saved-tables";
import { requireAdmin } from "./session";
import { getOrgStore } from "./store";
import { configFromQuery, configToQuery, type SavedItem } from "./table-config";
import { buildTable, presetsFor } from "./tables";

const clean = async (q: string) => configToQuery(configFromQuery(new URLSearchParams(String(q).slice(0, 20_000)), presetsFor(await loadAll())));

/** Свіжий список; без перезавантаження сторінки, щоб не збити те, що зараз складають. */
export async function listTables(): Promise<SavedItem[] | null> {
  await requireAdmin();
  return savedItems();
}

/** Новий шаблон або зміна наявного: назва, примітка, налаштування. */
export async function saveTemplate(t: { id?: string; name: string; note?: string | null; q: string }): Promise<SavedItem[] | null> {
  await requireAdmin();
  const store = await getOrgStore();
  const name = String(t.name).trim().slice(0, 80);
  if (!name) return savedItems();
  const row = { name, note: String(t.note ?? "").trim().slice(0, 160) || null, query: await clean(t.q) };
  const old = t.id ? (await store.all("saved_tables")).find((r) => r.id === t.id && r.kind === "template") : null;
  if (old) await store.update("saved_tables", old.id, row);
  else await store.insert("saved_tables", { ...row, kind: "template", month: null, formats: null, row_count: null, snapshot: null, created_by: await author(), created_at: new Date().toISOString() });
  return savedItems();
}

export async function deleteTable(id: string): Promise<SavedItem[] | null> {
  await requireAdmin();
  const store = await getOrgStore();
  if ((await store.all("saved_tables")).some((r) => r.id === id)) await store.remove("saved_tables", id);
  return savedItems();
}

/** Натиснули «Друк / зберегти PDF»: лишаємо таблицю в історії. */
export async function rememberPdf(query: string) {
  await requireAdmin();
  await remember(buildTable(await loadAll(), new URLSearchParams(String(query).slice(0, 20_000))), "PDF");
}
