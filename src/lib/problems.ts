import { normalizePlate } from "./act";
import type { Driver, InboxItem, Vehicle, VehicleProblem } from "./types";

export const PROBLEM_SCOPE: Record<VehicleProblem["scope"], string> = {
  truck: "Фура",
  trailer: "Причіп",
  set: "Не знаю (вся зчепка)",
};

/**
 * Які машини фарбуються червоним: проблема з фурою — фура, з причепом — причіп,
 * «не знаю» — і фура, і причіп.
 */
export function problemUnits(p: Pick<VehicleProblem, "scope" | "vehicle_id" | "trailer_id">): string[] {
  const ids = p.scope === "truck" ? [p.vehicle_id] : p.scope === "trailer" ? [p.trailer_id] : [p.vehicle_id, p.trailer_id];
  return ids.filter((x): x is string => Boolean(x));
}

/** Відкриті проблеми по кожній машині. */
export function openProblemsByUnit(problems: VehicleProblem[]) {
  const map = new Map<string, VehicleProblem[]>();
  for (const p of problems) {
    if (p.status !== "open") continue;
    for (const id of problemUnits(p)) map.set(id, [...(map.get(id) ?? []), p]);
  }
  return map;
}

/** Фура водія і причіп на ній. Водій вносить записи лише по них. */
export function unitsOfDriver(vehicles: Vehicle[], driverId: string) {
  const truck = vehicles.find((v) => v.kind === "truck" && (v.current_driver_id === driverId || v.second_driver_id === driverId)) ?? null;
  const trailer = truck?.trailer_id ? vehicles.find((v) => v.id === truck.trailer_id) ?? null : null;
  return { truck, trailer, ids: [truck?.id, trailer?.id].filter((x): x is string => Boolean(x)) };
}

// ---------- перший вхід водія ----------

/** Останні 9 цифр номера: +380 67 123 45 67, 067-123-45-67 і 671234567 — один номер. */
export function phoneKey(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 9 ? digits.slice(-9) : null;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[ʼ'’`]/g, "")
    .replace(/ё/g, "е")
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 1);

/**
 * Знайти водія за ПІБ і телефоном. Телефон має збігтися, а з ПІБ — хоча б
 * прізвище (порядок слів і зайві пробіли не важливі).
 */
export function matchDriver(drivers: Driver[], fullName: string, phone: string) {
  const key = phoneKey(phone);
  if (!key) return { driver: null, reason: "phone" as const };
  const byPhone = drivers.filter((d) => d.status !== "inactive" && phoneKey(d.phone) === key);
  if (!byPhone.length) return { driver: null, reason: "not_found" as const };
  const typed = new Set(words(fullName));
  const hit = byPhone.find((d) => words(d.full_name).some((w) => typed.has(w)));
  return hit ? { driver: hit, reason: null } : { driver: null, reason: "name" as const };
}

// ---------- файл з приміткою «що куди» ----------

export interface NoteSegment {
  vehicle_id: string;
  plate: string;
  /** Слова, по яких шукати рядки рахунку: «автономка», «болти». */
  keywords: string[];
  /** Сума, якщо адмін її написав у примітці. */
  amount: number | null;
  text: string;
}

const STOP = new Set(["фура", "фури", "фуру", "причіп", "причеп", "причепа", "на", "для", "та", "і", "й", "по", "до", "грн"]);

/** Основа слова: перші 5 літер — щоб «болти» знаходило «болт», а «форсунки» — «форсунка». */
const stem = (w: string) => w.slice(0, Math.max(4, Math.min(5, w.length)));

/**
 * Розібрати примітку: «автономка ад блю коробка болти - фура 3031, гайки форсунки 9091».
 * Кожна частина з номером машини (4 цифри) — свій шматок. Слова без номера
 * чіпляються до наступного номера.
 */
export function parseUploadNote(note: string, vehicles: Vehicle[]): NoteSegment[] {
  const byDigits = new Map<string, Vehicle[]>();
  for (const v of vehicles) {
    const m = normalizePlate(v.plate).match(/\d{4}/);
    if (m) byDigits.set(m[0], [...(byDigits.get(m[0]) ?? []), v]);
  }
  const tokens = note.split(/\s+/).filter(Boolean);
  const segments: NoteSegment[] = [];
  let pending: string[] = [];
  let amount: number | null = null;
  for (const raw of tokens) {
    const t = raw.replace(/[,;.:()–—-]+$/g, "").replace(/^[,;.:()–—-]+/g, "");
    if (!t) continue;
    const plate = t.match(/^(?:[a-zа-яії]{2})?(\d{4})(?:[a-zа-яії]{2})?$/i);
    const v = plate ? byDigits.get(plate[1]) : undefined;
    if (v && v.length === 1) {
      const text = pending.join(" ");
      segments.push({
        vehicle_id: v[0].id,
        plate: v[0].plate,
        keywords: words(text).filter((w) => !STOP.has(w)).map(stem),
        amount,
        text,
      });
      pending = [];
      amount = null;
      continue;
    }
    if (/^\d+([.,]\d+)?$/.test(t)) {
      amount = Number(t.replace(",", "."));
      continue;
    }
    pending.push(t);
  }
  // Хвіст без номера («… 9091 болти») — до останньої машини.
  if (pending.length && segments.length) {
    const last = segments[segments.length - 1];
    last.keywords.push(...words(pending.join(" ")).filter((w) => !STOP.has(w)).map(stem));
    last.text = `${last.text} ${pending.join(" ")}`.trim();
    if (amount != null && last.amount == null) last.amount = amount;
  }
  return segments;
}

/**
 * Рознести рядки рахунку по машинах за приміткою. Рядок іде туди, чиї слова
 * в ньому знайшлися. Рядки, які вже мають машину, не чіпаємо.
 */
export function applyNote(items: InboxItem[], segments: NoteSegment[]): InboxItem[] {
  if (!segments.length) return items;
  return items.map((it) => {
    if (it.vehicle_id) return it;
    const desc = words(it.description).map(stem);
    let best: NoteSegment | null = null;
    let score = 0;
    for (const s of segments) {
      const hits = s.keywords.filter((k) => desc.some((w) => w.startsWith(k) || k.startsWith(w))).length;
      if (hits > score) {
        best = s;
        score = hits;
      }
    }
    if (!best && segments.length === 1) best = segments[0];
    return best ? { ...it, vehicle_id: best.vehicle_id, plate: best.plate } : it;
  });
}
