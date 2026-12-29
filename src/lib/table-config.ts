import { formatDate } from "./domain";
import type { CellValue, ReportSheet } from "./reports";

/** Конструктор таблиць: чисті функції, спільні для перегляду в браузері, Excel і друку. */

export type ColType = "text" | "num" | "money" | "date";
export interface TableCol {
  key: string;
  label: string;
  /** Розділ, у якому стовпець лежить серед «ще можна додати». */
  group: string;
  type?: ColType;
  width?: number;
  /** Додавати в рядок «Разом». */
  sum?: boolean;
  /** За цим стовпцем зручно групувати й відбирати. */
  pick?: boolean;
}
export interface TableRow {
  id: string;
  /** Знак валюти рядка: гривні й євро ніколи не складаються. */
  cur?: string;
  v: Record<string, CellValue>;
}
export interface TableSet {
  id: string;
  cols: TableCol[];
  rows: TableRow[];
  /** Дані залежать від вибраного місяця. */
  month?: boolean;
}
export interface TableConfig {
  preset: string;
  set: string;
  title: string;
  cols: string[];
  sort: string;
  desc: boolean;
  group: string;
  /** Відбір: стовпець → які значення лишити. */
  only: Record<string, string[]>;
  /** Рядки, які сховали хрестиком. */
  hide: string[];
  /** Рядки для підпису внизу, через кому. Порожньо — без підпису. */
  sign: string;
}

export const signers = (sign: string) => sign.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 6);

const CUSTOM = "x:";
export const isCustom = (key: string) => key.startsWith(CUSTOM);
export const customKey = (label: string) => CUSTOM + label.trim().slice(0, 40);
const NONE = "не вказано";

const colOf = (set: TableSet, key: string): TableCol | undefined =>
  isCustom(key) ? { key, label: key.slice(CUSTOM.length), group: "Свої", width: 20 } : set.cols.find((c) => c.key === key);

const empty = (v: CellValue | undefined) => v === null || v === undefined || v === "";
const text = (v: CellValue | undefined) => (empty(v) ? NONE : String(v));

export function compare(a: CellValue | undefined, b: CellValue | undefined, desc: boolean): number {
  // Порожні завжди внизу, у який бік не сортуй.
  if (empty(a) || empty(b)) return Number(empty(a)) - Number(empty(b));
  const n = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "uk", { numeric: true });
  return desc ? -n : n;
}

export function valuesOf(set: TableSet, key: string): string[] {
  return [...new Set(set.rows.map((r) => text(r.v[key])))].sort((a, b) => Number(a === NONE) - Number(b === NONE) || a.localeCompare(b, "uk"));
}

export interface TableBlock {
  label: string | null;
  rows: TableRow[];
  totals: CellValue[][];
}
export interface TableView {
  cols: TableCol[];
  blocks: TableBlock[];
  totals: CellValue[][];
  count: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function totalsOf(cols: TableCol[], rows: TableRow[], word: string): CellValue[][] {
  if (rows.length < 2 || !cols.some((c) => c.sum)) return [];
  const money = cols.some((c) => c.sum && c.type === "money");
  const curs = money ? [...new Set(rows.map((r) => r.cur ?? ""))] : [null];
  const at = cols.findIndex((c) => !c.sum);
  return curs.map((cur) => {
    const part = cur === null ? rows : rows.filter((r) => (r.cur ?? "") === cur);
    const line = cols.map((c): CellValue => (c.sum ? r2(part.reduce((s, r) => s + (Number(r.v[c.key]) || 0), 0)) : c.key === "cur" && cur ? cur : null));
    if (at >= 0) line[at] = curs.length > 1 ? `${word}, ${cur}` : word;
    return line;
  });
}

/** Застосовує налаштування до даних: відбір, сортування, групи, підсумки. */
export function applyTable(set: TableSet, cfg: TableConfig): TableView {
  const cols = [...new Set(cfg.cols)].map((k) => colOf(set, k)).filter((c): c is TableCol => Boolean(c));
  const only = Object.entries(cfg.only).filter(([k, v]) => v.length && set.cols.some((c) => c.key === k));
  const hide = new Set(cfg.hide);
  let rows = set.rows.filter((r) => !hide.has(r.id) && only.every(([k, v]) => v.includes(text(r.v[k]))));
  if (cfg.sort) rows = [...rows].sort((a, b) => compare(a.v[cfg.sort], b.v[cfg.sort], cfg.desc));

  if (cols.some((c) => c.type === "money")) {
    const curs = new Set(rows.map((r) => r.cur ?? ""));
    if (curs.size > 1) {
      if (!cols.some((c) => c.key === "cur")) cols.push({ key: "cur", label: "Валюта", group: "Гроші", width: 8 });
    } else {
      const cur = [...curs][0];
      if (cur) cols.forEach((c, i) => c.type === "money" && (cols[i] = { ...c, label: `${c.label}, ${cur}` }));
    }
  }

  const groupBy = cfg.group && set.cols.some((c) => c.key === cfg.group) ? cfg.group : "";
  let blocks: TableBlock[] = [{ label: null, rows, totals: [] }];
  if (groupBy) {
    const map = new Map<string, TableRow[]>();
    for (const r of rows) map.set(text(r.v[groupBy]), [...(map.get(text(r.v[groupBy])) ?? []), r]);
    const keys = [...map.keys()];
    // Розділи зведення стоять у своєму порядку, решта — за абеткою.
    if (set.id !== "summary") keys.sort((a, b) => Number(a === NONE) - Number(b === NONE) || a.localeCompare(b, "uk"));
    blocks = keys.map((label) => ({ label, rows: map.get(label)!, totals: keys.length > 1 ? totalsOf(cols, map.get(label)!, "Разом у групі") : [] }));
  }
  return { cols, blocks, totals: totalsOf(cols, rows, "Разом"), count: rows.length };
}

export const cellText = (v: CellValue | undefined, col: TableCol): string => {
  if (empty(v)) return "";
  if (col.type === "date" && /^\d{4}-\d{2}-\d{2}/.test(String(v))) return formatDate(String(v));
  if (typeof v === "number") return col.key === "year" ? String(v) : v.toLocaleString("uk-UA", { maximumFractionDigits: 2, minimumFractionDigits: col.type === "money" ? 2 : 0 });
  return String(v);
};

/** Таблиця як аркуш звіту для Excel і друку. */
export function toSheet(set: TableSet, cfg: TableConfig): ReportSheet {
  const view = applyTable(set, cfg);
  const rows: CellValue[][] = [];
  const strong: number[] = [];
  const bold = (row: CellValue[]) => {
    strong.push(rows.length);
    rows.push(row);
  };
  for (const b of view.blocks) {
    if (b.label !== null) bold(view.cols.map((_, i) => (i ? null : `${b.label} (${b.rows.length})`)));
    for (const r of b.rows) rows.push(view.cols.map((c) => (typeof r.v[c.key] === "number" ? r.v[c.key] : cellText(r.v[c.key], c) || null)));
    b.totals.forEach(bold);
  }
  view.totals.forEach(bold);
  return {
    name: cfg.title.replace(/[\\/?*[\]:]/g, " ").trim() || "Таблиця",
    columns: view.cols.map((c) => ({ header: c.label, width: c.width ?? 14, money: c.type === "money", plain: c.key === "year" })),
    rows,
    strong,
  };
}

// ---------- налаштування в адресі ----------

export function configToQuery(cfg: TableConfig, month?: string): string {
  const q = new URLSearchParams({ t: cfg.preset, set: cfg.set, name: cfg.title });
  for (const c of cfg.cols) q.append("c", c);
  if (cfg.sort) q.set("s", (cfg.desc ? "-" : "") + cfg.sort);
  if (cfg.group) q.set("g", cfg.group);
  for (const [k, vals] of Object.entries(cfg.only)) for (const v of vals) q.append("f", `${k}=${v}`);
  for (const h of cfg.hide) q.append("h", h);
  if (cfg.sign.trim()) q.set("sign", cfg.sign);
  if (month) q.set("month", month);
  return q.toString();
}

/** Читає налаштування з адреси; без стовпців повертає стандартні для вибраної заготовки. */
export function configFromQuery(q: URLSearchParams, presets: TableConfig[]): TableConfig {
  const base = presets.find((p) => p.preset === q.get("t")) ?? presets[0];
  if (!q.has("c")) return base;
  const only: Record<string, string[]> = {};
  for (const f of q.getAll("f")) {
    const at = f.indexOf("=");
    if (at > 0) (only[f.slice(0, at)] ??= []).push(f.slice(at + 1));
  }
  const s = q.get("s") ?? "";
  return {
    preset: base.preset,
    set: base.set,
    title: (q.get("name") ?? base.title).slice(0, 80),
    cols: q.getAll("c").slice(0, 60),
    sort: s.replace(/^-/, ""),
    desc: s.startsWith("-"),
    group: q.get("g") ?? "",
    only,
    hide: q.getAll("h"),
    sign: (q.get("sign") ?? "").slice(0, 120),
  };
}

const preset = (id: string, set: string, title: string, cols: string[], more: Partial<TableConfig> = {}): TableConfig => ({ preset: id, set, title, cols, sort: "", desc: false, group: "", only: {}, hide: [], sign: "", ...more });

export const PRESETS: TableConfig[] = [
  preset("fleet", "trucks", "Дані по фурах", ["truck", "make", "year", "status", "drivers", "trailer", "km", "service"], { sort: "truck" }),
  preset("owners", "trucks", "Чия фура", ["truck", "trailer", "drivers"], { sort: "truck", group: "owner" }),
  preset("summary", "summary", "Загальні дані", ["name", "value", "unit"], { group: "section" }),
  preset("money", "money", "Гроші по фурах", ["truck", "act_km", "income", "tires", "repair", "other", "profit"], { sort: "profit", desc: true }),
  preset("trailers", "trailers", "Причепи", ["trailer", "make", "year", "axles", "truck", "owner"], { sort: "trailer" }),
  preset("drivers", "drivers", "Водії", ["driver", "phone", "status", "truck"], { sort: "driver" }),
  preset("documents", "documents", "Документи", ["whose", "type", "number", "until", "left"], { sort: "until" }),
  preset("expenses", "expenses", "Витрати", ["date", "unit", "category", "what", "supplier", "wallet", "amount"], { sort: "date" }),
  preset("debts", "debts", "Борги", ["supplier", "count", "oldest", "amount"], { sort: "oldest" }),
];

/** «29.12.2026, 19:20» за Києвом. */
export const stamp = (iso: string) => new Date(iso).toLocaleString("uk-UA", { timeZone: "Europe/Kyiv", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Шаблон чи запис історії для браузера, без самої таблиці. */
export interface SavedItem {
  id: string;
  kind: "template" | "history";
  name: string;
  note: string | null;
  q: string;
  month: string | null;
  formats: string | null;
  count: number | null;
  by: string | null;
  at: string;
  /** Чи збережено саму таблицю, якою вона була. */
  full: boolean;
}
