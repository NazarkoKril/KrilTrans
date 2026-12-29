import type {
  CalendarEvent,
  DirectionFilter,
  DocumentRecord,
  Driver,
  Expense,
  Income,
  KmRate,
  Vehicle,
} from "./types";

/** Нагадування про документи: за 14 і за 7 днів, плюс коли прострочено. */
export const REMINDER_STAGES = [14, 7, 0] as const;
export type ReminderStage = (typeof REMINDER_STAGES)[number];

/** Сьогоднішня дата (YYYY-MM-DD) за київським часом. */
export function todayKyiv(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Кількість днів від `from` до `to` (обидві у форматі YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type ExpiryState = "expired" | "week" | "soon" | "ok" | "none";

/** Стан документа: прострочений, ≤7 днів, ≤14 днів, у нормі чи без дати. */
export function expiryState(expiresOn: string | null, today: string): ExpiryState {
  if (!expiresOn) return "none";
  const left = daysBetween(today, expiresOn);
  if (left < 0) return "expired";
  if (left <= 7) return "week";
  if (left <= 14) return "soon";
  return "ok";
}

export function daysLeftLabel(expiresOn: string | null, today: string): string {
  if (!expiresOn) return "без терміну";
  const left = daysBetween(today, expiresOn);
  if (left < 0) return `прострочено ${-left} дн.`;
  if (left === 0) return "закінчується сьогодні";
  return `${left} дн.`;
}

/**
 * Які нагадування треба надіслати сьогодні. Для кожного документа беремо
 * найсуворіший етап, якого вже досягнуто і ще не надсилали. Тому, якщо
 * щоденний запуск колись пропуститься, нагадування все одно прийде наступного дня.
 */
export function remindersDue(
  documents: DocumentRecord[],
  sent: { document_id: string; stage: number }[],
  today: string,
): { document: DocumentRecord; stage: ReminderStage; daysLeft: number }[] {
  const sentSet = new Set(sent.map((s) => `${s.document_id}:${s.stage}`));
  const result: { document: DocumentRecord; stage: ReminderStage; daysLeft: number }[] = [];
  for (const doc of documents) {
    if (doc.archived_at || !doc.expires_on) continue;
    const left = daysBetween(today, doc.expires_on);
    const reached = REMINDER_STAGES.filter((s) => (s === 0 ? left < 0 : left <= s));
    if (reached.length === 0) continue;
    const strictest = reached[reached.length - 1];
    if (sentSet.has(`${doc.id}:${strictest}`)) continue;
    result.push({ document: doc, stage: strictest, daysLeft: left });
  }
  return result;
}

/** Ставка за км на дату: спершу персональна ставка машини, інакше спільна для напрямку. */
export function rateOn(
  rates: KmRate[],
  directionId: string,
  vehicleId: string,
  date: string,
): KmRate | null {
  const pick = (list: KmRate[]) =>
    list
      .filter((r) => r.valid_from <= date)
      .sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1))[0] ?? null;
  const own = rates.filter((r) => r.direction_id === directionId && r.vehicle_id === vehicleId);
  return pick(own) ?? pick(rates.filter((r) => r.direction_id === directionId && !r.vehicle_id));
}

/**
 * Дохід із запису: сума зі звіту Нової пошти, а якщо її не вказано —
 * закриті км × ставка, що діяла на кінець періоду. GPS для доходу не
 * використовується: через РЕБ він часто рахує відстань неправильно.
 */
export function incomeAmount(entry: Income, rates: KmRate[]): number {
  if (entry.amount != null) return Number(entry.amount);
  const rate = rateOn(rates, entry.direction_id, entry.vehicle_id, entry.period_to);
  return rate ? entry.km * rate.rate_per_km : 0;
}

export function revenueFor(entries: Income[], rates: KmRate[]): number {
  const total = entries.reduce((s, e) => s + incomeAmount(e, rates), 0);
  return Math.round(total * 100) / 100;
}

/** Фури, яким скоро ТО: від найкритичнішої (найменше км лишилось). */
export function serviceQueue(vehicles: Vehicle[], withinKm = 2000) {
  return vehicles
    .filter((v) => v.kind === "truck" && v.odometer_km != null && v.next_service_km != null)
    .map((v) => ({ vehicle: v, left: v.next_service_km! - v.odometer_km! }))
    .filter((x) => x.left <= withinKm)
    .sort((a, b) => a.left - b.left);
}

/** Водії, закріплені за фурою (до двох). */
export function crewOf(v: Vehicle): string[] {
  return [v.current_driver_id, v.second_driver_id].filter((x): x is string => Boolean(x));
}

/** Назва з псевдонімом: «BC 3031 HI (Біла)». */
export function vehicleName(v: Pick<Vehicle, "plate" | "alias"> | undefined | null): string {
  if (!v) return "—";
  return v.alias ? `${v.plate} (${v.alias})` : v.plate;
}

export function inDirection<T extends { direction_id: string | null }>(
  items: T[],
  filter: DirectionFilter,
): T[] {
  return filter === "all" ? items : items.filter((i) => i.direction_id === filter);
}

export function inMonth(date: string, month: string): boolean {
  return date.slice(0, 7) === month;
}

export function sumBy<T>(items: T[], key: (item: T) => string, value: (item: T) => number) {
  const out = new Map<string, number>();
  for (const it of items) out.set(key(it), (out.get(key(it)) ?? 0) + value(it));
  return out;
}

export function expenseTotal(expenses: Expense[]): number {
  return Math.round(expenses.reduce((s, e) => s + Number(e.amount), 0) * 100) / 100;
}

/** Події, що перетинаються з проміжком [from, to]. */
export function eventsBetween(events: CalendarEvent[], from: string, to: string) {
  return events
    .filter((e) => e.starts_on <= to && (e.ends_on ?? e.starts_on) >= from)
    .sort((a, b) => (a.starts_on < b.starts_on ? -1 : 1));
}

export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("uk-UA", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDate(date: string | null): string {
  if (!date) return "—";
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

/** Пошук без урахування регістру та пробілів: "3031" знайде "BC 3031 HI". */
export function matches(haystack: (string | null | undefined)[], query: string): boolean {
  const q = query.toLowerCase().replace(/\s+/g, "");
  if (!q) return true;
  return haystack.some((h) => (h ?? "").toLowerCase().replace(/\s+/g, "").includes(q));
}

/** Одна людина може мати дві картки: нашу і в кабінеті партнера, на чиїй фурі вона їздить. */
export const personOf = (d: { id: string; linked_driver_id?: string | null }) => d.linked_driver_id ?? d.id;

/** Картка, з якою людина зараз працює: та, що на фурі; якщо жодна чи обидві — основна. */
export function activeDriver(drivers: Driver[], vehicles: Vehicle[], id: string): Driver | undefined {
  const one = drivers.find((d) => d.id === id);
  if (!one) return undefined;
  const cards = drivers.filter((d) => personOf(d) === personOf(one)).sort((a, b) => Number(Boolean(a.linked_driver_id)) - Number(Boolean(b.linked_driver_id)));
  return cards.find((d) => vehicles.some((v) => v.current_driver_id === d.id || v.second_driver_id === d.id)) ?? cards[0];
}
