/**
 * Розбір акту наданих послуг (оренда транспортного засобу з екіпажем).
 * Працює з таблицею як з масивом рядків, тож не залежить від формату файлу:
 * Excel читається в такий масив у act-import.ts.
 */

export type Cell = string | number | boolean | Date | null | undefined;

export interface ActLine {
  n: number;
  service: string;
  route: string;
  unit: string;
  qty: number;
  price: number;
  amount: number;
  date_from: string | null;
  date_to: string | null;
  kind: "km" | "service";
}

export interface ParsedAct {
  plate: string | null;
  car: string | null;
  customer: string | null;
  contract: string | null;
  contract_date: string | null;
  period_from: string | null;
  period_to: string | null;
  lines: ActLine[];
  /** «Всього послуга» з акту (сума кількостей). */
  total_qty: number | null;
  /** «Сума всього» з акту. */
  total: number | null;
}

const DATE_RE = /(\d{2})\.(\d{2})\.(\d{4})/;

export function toIsoDate(value: Cell): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // read-excel-file віддає дати в UTC опівночі.
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && value > 20000 && value < 80000) {
    // Excel рахує дні від 30.12.1899.
    return new Date(Date.UTC(1899, 11, 30) + value * 86400000).toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    const m = value.match(DATE_RE);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  }
  return null;
}

/** «8 228,00», «7 313.68», 15.4 → число. */
export function toNumber(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const s = value.replace(/[\s  ]/g, "").replace(/грн|uah|₴/gi, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

const LOOKALIKE: Record<string, string> = {
  А: "A", В: "B", Е: "E", І: "I", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", Х: "X", У: "Y",
};

/** Номер для порівняння: без пробілів, кирилиця-двійники → латиниця. «ВС 9731 ТР» = «BC9731TP». */
export function normalizePlate(plate: string): string {
  return plate
    .toUpperCase()
    .replace(/[\s\-–.]/g, "")
    .replace(/[АВЕІКМНОРСТХУ]/g, (ch) => LOOKALIKE[ch] ?? ch);
}

const text = (c: Cell) => (c == null ? "" : String(c)).replace(/\s+/g, " ").trim();
const round2 = (n: number) => Math.round(n * 100) / 100;

function headerIndex(row: Cell[], ...needles: string[]): number {
  return row.findIndex((c) => {
    const t = text(c).toLowerCase();
    return needles.some((n) => t.startsWith(n));
  });
}

export function parseAct(rows: Cell[][]): ParsedAct {
  const all = rows.map((r) => r.map(text).join(" ")).join("\n");
  const intro = all.replace(/\s+/g, " ");

  const plate = intro.match(/державним\s+номером\s+([A-ZА-ЯІЇЄ]{2}\s?\d{4}\s?[A-ZА-ЯІЇЄ]{2})/i)?.[1] ?? null;
  const period = intro.match(/період\s+з\s+(\d{2}\.\d{2}\.\d{4})\s+по\s+(\d{2}\.\d{2}\.\d{4})/i);
  const contract = intro.match(/договор[уи]\s+№?\s*([^\s,]+)\s+від\s+(\d{2}\.\d{2}\.\d{4})/i);
  const car = intro.match(/марки\s+(.+?)\s+з\s+державним/i)?.[1] ?? null;
  const customer = intro.match(/^(.*?),?\s*надалі\s+«?Орендар»?/i)?.[1]?.trim() ?? null;

  // Шапка таблиці: рядок, де є «Маршрут» і «Кількість».
  const h = rows.findIndex((r) => headerIndex(r, "маршрут") >= 0 && headerIndex(r, "кількість") >= 0);
  const lines: ActLine[] = [];
  let totalQty: number | null = null;
  let total: number | null = null;

  if (h >= 0) {
    const head = rows[h];
    const col = {
      n: headerIndex(head, "№"),
      service: headerIndex(head, "послуга"),
      route: headerIndex(head, "маршрут"),
      unit: headerIndex(head, "од"),
      qty: headerIndex(head, "кількість"),
      from: headerIndex(head, "дата відправ"),
      to: headerIndex(head, "дата прибут"),
      price: headerIndex(head, "вартість", "ціна", "тариф"),
      amount: headerIndex(head, "сума"),
    };
    for (const row of rows.slice(h + 1)) {
      const joined = row.map(text).join(" ").toLowerCase();
      if (joined.includes("всього послуга")) {
        totalQty = row.map(toNumber).find((x) => x !== null) ?? null;
        continue;
      }
      if (joined.includes("сума всього") || joined.includes("всього до сплати") || joined.includes("разом")) {
        const nums = row.map(toNumber).filter((x): x is number => x !== null);
        if (nums.length) total = nums[nums.length - 1];
        continue;
      }
      const route = text(row[col.route]);
      const qty = toNumber(row[col.qty]);
      const amount = toNumber(row[col.amount]);
      // Рядок нумерації колонок (1, 2, 3…) і порожні рядки пропускаємо.
      if (!/[a-zа-яіїє]/i.test(route) || qty === null || amount === null) continue;
      const price = toNumber(row[col.price]) ?? (qty ? round2(amount / qty) : 0);
      lines.push({
        n: toNumber(row[col.n]) ?? lines.length + 1,
        service: text(row[col.service]),
        route,
        unit: text(row[col.unit]),
        qty,
        price,
        amount,
        date_from: toIsoDate(row[col.from]),
        date_to: toIsoDate(row[col.to]),
        kind: "km",
      });
    }
  }

  // Кілометрові рядки — ті, де ціна найчастіша (22 грн/км); решта — окремі послуги (простій тощо).
  const counts = new Map<number, number>();
  for (const l of lines) counts.set(l.price, (counts.get(l.price) ?? 0) + 1);
  const kmPrice = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const l of lines) l.kind = l.price === kmPrice ? "km" : "service";

  return {
    plate,
    car,
    customer,
    contract: contract?.[1] ?? null,
    contract_date: contract ? toIsoDate(contract[2]) : null,
    period_from: period ? toIsoDate(period[1]) : null,
    period_to: period ? toIsoDate(period[2]) : null,
    lines,
    total_qty: totalQty,
    total,
  };
}

export interface ActCheckContext {
  /** Фура, знайдена за номером (якщо є). */
  vehicleFound: boolean;
  /** Ставка за км у програмі на кінець періоду. */
  rate: number | null;
  /** Чи вже є такий самий акт. */
  duplicate: boolean;
  /** Інші акти цієї фури, чий період перетинається з цим (напр. «01.12–07.12»). */
  overlaps?: string[];
}

export const actKm = (a: Pick<ParsedAct, "lines">) => round2(a.lines.filter((l) => l.kind === "km").reduce((s, l) => s + l.qty, 0));
export const actSum = (a: Pick<ParsedAct, "lines">) => round2(a.lines.reduce((s, l) => s + l.amount, 0));

/** Що в акті не так. Порожній список означає, що акт можна зараховувати без перевірки. */
export function checkAct(act: ParsedAct, ctx: ActCheckContext): string[] {
  const issues: string[] = [];
  if (!act.plate) issues.push("У акті не знайдено номер машини");
  else if (!ctx.vehicleFound) issues.push(`Фури ${act.plate} немає в автопарку`);
  if (!act.period_from || !act.period_to) issues.push("Не знайдено період акту");
  if (act.lines.length === 0) issues.push("У акті не знайдено рядків з маршрутами");
  const sum = actSum(act);
  if (act.total === null) issues.push("Не знайдено «Сума всього»");
  else if (Math.abs(sum - act.total) > 0.01) issues.push(`Сума рядків ${sum} не дорівнює «Сума всього» ${act.total}`);
  for (const l of act.lines) {
    if (Math.abs(round2(l.qty * l.price) - l.amount) > 0.01) issues.push(`Рядок ${l.n}: ${l.qty} × ${l.price} ≠ ${l.amount}`);
  }
  const kmPrice = act.lines.find((l) => l.kind === "km")?.price;
  if (ctx.rate !== null && kmPrice !== undefined && Math.abs(kmPrice - ctx.rate) > 0.001) {
    issues.push(`Ціна за км в акті ${kmPrice} грн, а в програмі ${ctx.rate} грн`);
  }
  if (ctx.duplicate) issues.push("Такий акт уже завантажено");
  else for (const o of ctx.overlaps ?? []) issues.push(`Період перетинається з іншим актом цієї фури (${o}): чи не порахуємо км двічі?`);
  return issues;
}
