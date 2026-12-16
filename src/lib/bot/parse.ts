import { normalizePlate } from "../act";
import type { Driver, ExpenseCategory, Vehicle } from "../types";

/** Що бот упізнав у рядку адміна: «автономка 3031 Петренко 4500». */
export interface ParsedLine {
  /** Машини з цими 4 цифрами (якщо дві — бот дасть вибрати). */
  vehicles: Vehicle[];
  /** 4 цифри, яких немає серед машин. */
  unknownPlate: string | null;
  driver: Driver | null;
  amount: number | null;
  description: string;
}

const clean = (t: string) => t.replace(/^[,;.:()–—-]+|[,;.:()–—-]+$/g, "");
const low = (s: string) => s.toLowerCase().replace(/[ʼ'’`]/g, "").replace(/ё/g, "е");

/** Прізвище в будь-якому відмінку: «Петренко», «Петренку», «петренка» — перші 5 літер. */
function findDriver(token: string, drivers: Driver[]) {
  const t = low(token);
  if (t.length < 3 || /\d/.test(t)) return null;
  const exact = drivers.filter((d) => low(d.full_name).split(/\s+/)[0] === t);
  if (exact.length === 1) return exact[0];
  if (t.length < 5) return null;
  const stem = t.slice(0, Math.max(5, t.length - 2));
  const near = drivers.filter((d) => low(d.full_name).split(/\s+/)[0].startsWith(stem));
  return near.length === 1 ? near[0] : null;
}

/**
 * Розібрати один рядок: 4 цифри — фура, прізвище — водій, інше число — сума,
 * решта слів — опис. «4 500», «4500 грн», «4500₴» — теж сума.
 */
export function parseLine(line: string, vehicles: Vehicle[], drivers: Driver[]): ParsedLine {
  const byDigits = new Map<string, Vehicle[]>();
  for (const v of vehicles) {
    const m = normalizePlate(v.plate).match(/\d{4}/);
    if (m) byDigits.set(m[0], [...(byDigits.get(m[0]) ?? []), v]);
  }
  // «4 500» → «4500», але «3031 4500» лишається двома числами
  const text = line.replace(/(?<!\d)(\d{1,3})\s(\d{3})(?!\d)/g, "$1$2").replace(/(\d)\s*(грн|₴|uah)\b/gi, "$1").replace(/₴/g, "");
  const out: ParsedLine = { vehicles: [], unknownPlate: null, driver: null, amount: null, description: "" };
  const rest: string[] = [];
  for (const raw of text.split(/\s+/)) {
    const t = clean(raw);
    if (!t || /^(грн|₴|uah)$/i.test(t)) continue;
    const plate = t.match(/^(?:[a-zа-яії]{2})?(\d{4})(?:[a-zа-яії]{2})?$/i);
    if (plate && !out.vehicles.length && byDigits.has(plate[1])) {
      out.vehicles = byDigits.get(plate[1])!;
      continue;
    }
    if (/^\d+([.,]\d+)?$/.test(t)) {
      if (out.amount == null) out.amount = Number(t.replace(",", "."));
      else if (/^\d{4}$/.test(t) && !out.unknownPlate) out.unknownPlate = t;
      continue;
    }
    if (!out.driver) {
      const d = findDriver(t, drivers);
      if (d) {
        out.driver = d;
        continue;
      }
    }
    rest.push(raw.replace(/[,;]+$/, ""));
  }
  // Одне 4-значне число без машини: це сума, а не номер (наприклад «мийка 3000»).
  out.description = rest.join(" ").trim();
  return out;
}

const CATEGORY_WORDS: [ExpenseCategory, RegExp][] = [
  ["tires", /шин|колес|покришк|балон/],
  ["fines", /штраф/],
  ["insurance", /страх|поліс|осаго|зелена карта/],
  ["tolls", /платн|дорог|збір|стоянк|паркув|мийк|мойк/],
  ["parts", /фільтр|фонар|лампа|запчаст|колодк|ремін|акумул|фара|дзеркал|болт|гайк|масло|олив|антифриз|ad ?blue|адблю|ад блю/],
  ["repair", /ремонт|сто\b|автономк|діагност|заміна|зварк|розвал|сервіс|то\b/],
];

/** Категорія витрати за словами опису. Не впізнали — «Інше». */
export function guessCategory(description: string): ExpenseCategory {
  const d = low(description);
  for (const [k, re] of CATEGORY_WORDS) if (re.test(d)) return k;
  return "other";
}

/** Дата «28.12», «28.12.26», «2026-12-28». Без року — найближча в майбутньому чи сьогодні. */
export function parseDate(s: string, today: string): string | null {
  const t = s.trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return t;
  const m = t.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/);
  if (!m) return null;
  const [d, mo] = [Number(m[1]), Number(m[2])];
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
  let y = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(today.slice(0, 4));
  const pad = (n: number) => String(n).padStart(2, "0");
  let out = `${y}-${pad(mo)}-${pad(d)}`;
  // без року і дата далеко в минулому (грудень → січень) — наступний рік
  if (!m[3] && out < today && Number(today.slice(5, 7)) - mo > 6) {
    y += 1;
    out = `${y}-${pad(mo)}-${pad(d)}`;
  }
  return out;
}

/** Період «1.12–15.12», «1.12 - 15.12», «з 1.12 по 15.12». */
export function parsePeriod(s: string, today: string): { from: string; to: string } | null {
  const parts = s.replace(/^з\s+/i, "").split(/\s*(?:–|—|-|по|до)\s*/i).filter(Boolean);
  if (parts.length !== 2) return null;
  const from = parseDate(parts[0], today);
  let to = parseDate(parts[1], today);
  if (!from || !to) return null;
  // «20.12–5.01»: друга дата в наступному році
  if (to < from && /^\d{1,2}[./]\d{1,2}$/.test(parts[1].trim())) to = `${Number(to.slice(0, 4)) + 1}${to.slice(4)}`;
  return to < from ? null : { from, to };
}

/** Число з тексту водія: «615 170», «615170 км», «615.170». */
export function parseKm(s: string): number | null {
  const d = s.replace(/км|km/gi, "").replace(/[\s.,]/g, "");
  return /^\d{1,7}$/.test(d) ? Number(d) : null;
}

/** «600 мийка» або «мийка 600» → сума і опис. */
export function parseAmountLine(s: string): { amount: number | null; description: string } {
  const text = s.replace(/(?<!\d)(\d{1,3})\s(\d{3})(?!\d)/g, "$1$2");
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(?:грн|₴|uah)?/i);
  if (!m) return { amount: null, description: s.trim() };
  const description = text.replace(m[0], " ").replace(/\s+/g, " ").trim();
  return { amount: Number(m[1].replace(",", ".")), description };
}
