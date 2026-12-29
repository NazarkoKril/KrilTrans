import type { SavedItem } from "./table-config";

/** Поки базу не оновили, шаблони й історія живуть у браузері цього пристрою. */
export const LOCAL_KEY = "kt-library";
let org = "";
/** Конструктор повідомляє, чий це кабінет і чи база ще не готова. */
export function setLocalOrg(name: string | null) {
  try {
    if (name) sessionStorage.setItem(LOCAL_KEY, name);
    else sessionStorage.removeItem(LOCAL_KEY);
  } catch {}
  org = name ?? "";
}
const current = () => {
  try {
    return org || sessionStorage.getItem(LOCAL_KEY) || "";
  } catch {
    return org;
  }
};

export function readLocal(name: string): SavedItem[] {
  try {
    const list = JSON.parse(localStorage.getItem(`${LOCAL_KEY}:${name}`) ?? "[]") as SavedItem[];
    // Перша версія конструктора зберігала лише назву й налаштування.
    const first = (JSON.parse(localStorage.getItem(`kt-tables:${name}`) ?? "[]") as { name: string; q: string }[]).map((x): SavedItem => ({ id: `first:${x.q}`, kind: "template", name: x.name, note: null, q: x.q, month: null, formats: null, count: null, by: null, at: "2026-12-29T17:00:00Z", full: false }));
    return [...list, ...first].filter((x) => x && typeof x.name === "string" && typeof x.q === "string");
  } catch {
    return [];
  }
}
export function writeLocal(name: string, items: SavedItem[]) {
  try {
    localStorage.setItem(`${LOCAL_KEY}:${name}`, JSON.stringify(items.slice(0, 80)));
    localStorage.removeItem(`kt-tables:${name}`);
  } catch {}
  listeners.forEach((f) => f());
}

const listeners = new Set<() => void>();
export const subscribeLocal = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const rawLocal = (name: string) => {
  try {
    return `${localStorage.getItem(`${LOCAL_KEY}:${name}`) ?? ""}|${localStorage.getItem(`kt-tables:${name}`) ?? ""}`;
  } catch {
    return "|";
  }
};

/** Історія на пристрої: лише налаштування, без копії таблиці. */
export function noteLocal(query: string, format: string, count: number | null = null) {
  const name = current();
  if (!name) return;
  const q = new URLSearchParams(query);
  const month = q.get("month");
  q.delete("month");
  const list = readLocal(name);
  const old = list.find((x) => x.kind === "history" && x.q === q.toString() && x.month === month);
  const formats = [...new Set([...(old?.formats ?? "").split(", ").filter(Boolean), format])].join(", ");
  const item: SavedItem = { id: old?.id ?? crypto.randomUUID(), kind: "history", name: q.get("name") || "Таблиця", note: null, q: q.toString(), month, formats, count: count ?? old?.count ?? null, by: null, at: new Date().toISOString(), full: false };
  writeLocal(name, [item, ...list.filter((x) => x !== old)]);
}
