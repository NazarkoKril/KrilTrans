import "server-only";
import type { Report } from "./reports";
import { getRole } from "./session";
import { getOrgStore, MAIN_ORG } from "./store";
import type { SavedItem } from "./table-config";
import type { SavedTable } from "./types";

/** Скільки останніх файлів тримаємо в історії кабінету. */
const KEEP = 50;
/** Дуже великі таблиці в історії лишаємо без копії, лише з налаштуваннями. */
const MAX_COPY = 300_000;

const toItem = (r: SavedTable): SavedItem => ({ id: r.id, kind: r.kind, name: r.name, note: r.note, q: r.query, month: r.month, formats: r.formats, count: r.row_count, by: r.created_by, at: r.created_at, full: Boolean(r.snapshot) });
const newest = (a: SavedTable, b: SavedTable) => b.created_at.localeCompare(a.created_at);

/** Шаблони й історія свого кабінету; null, поки базу не оновили файлом 0015. */
export async function savedItems(): Promise<SavedItem[] | null> {
  const rows = await (await getOrgStore()).all("saved_tables").catch(() => null);
  return rows && rows.sort(newest).map(toItem);
}

/** Ім'я того, хто зробив. Коли ми відкрили кабінет партнера, свого імені там не лишаємо. */
export async function author(): Promise<string | null> {
  const me = await getRole();
  if (me.role !== "admin" || (me.main && me.org !== MAIN_ORG)) return null;
  return me.name || null;
}

/** Записує зроблений файл в історію. Збій історії ніколи не заважає отримати сам файл. */
export async function remember(made: { report: Report; name: string; query: string; month: string | null; count: number }, format: "Excel" | "PDF") {
  try {
    const store = await getOrgStore();
    const list = (await store.all("saved_tables")).filter((r) => r.kind === "history").sort(newest);
    const text = JSON.stringify(made.report);
    const now = new Date().toISOString();
    // Та сама таблиця ще раз (спершу Excel, потім PDF) — той самий рядок історії.
    const last = list.find((r) => r.query === made.query && r.month === made.month);
    const by = await author();
    if (last?.snapshot && last.created_by === by && sameReport(last.snapshot, made.report)) {
      await store.update("saved_tables", last.id, { created_at: now, formats: [...new Set([...(last.formats ?? "").split(", ").filter(Boolean), format])].join(", ") });
      return;
    }
    await store.insert("saved_tables", { kind: "history", name: made.name.trim() || "Таблиця", note: null, query: made.query, month: made.month, formats: format, row_count: made.count, snapshot: text.length > MAX_COPY ? null : made.report, created_by: by, created_at: now });
    for (const r of list.slice(KEEP - 1)) await store.remove("saved_tables", r.id);
  } catch (e) {
    console.warn("saved_tables:", e instanceof Error ? e.message : e);
  }
}

/** База (jsonb) міняє порядок полів, тому порівнюємо самі рядки, а не текст. */
function sameReport(a: Report, b: Report) {
  const core = (r: Report) => JSON.stringify([r.title, r.sign ?? [], r.sheets.map((s) => [s.columns.map((c) => c.header), s.rows, s.strong ?? []])]);
  return core(a) === core(b);
}

/** Таблиця з історії, якою вона була того дня. Лише зі свого кабінету. */
export async function fromHistory(id: string | null): Promise<(SavedTable & { snapshot: Report }) | null> {
  if (!id) return null;
  const row = (await (await getOrgStore()).all("saved_tables").catch(() => [])).find((r) => r.id === id);
  return row?.snapshot ? { ...row, snapshot: row.snapshot } : null;
}
