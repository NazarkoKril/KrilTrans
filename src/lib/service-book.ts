import type { AppData } from "./data";
import { daysBetween, expenseTotal, formatDate, todayKyiv, vehicleName } from "./domain";
import { COUPLING, EXPENSE_CATEGORY } from "./labels";
import { problemUnits } from "./problems";
import type { Report, ReportSheet } from "./reports";
import { TIRE_EVENT, tireKm, tireTitle, wheelPositions } from "./tires";
import type { Expense, Vehicle } from "./types";
import { BOOK_KIND, type BookKind, type BookOptions } from "./book-options";

export interface BookItem {
  text: string;
  sum: number | null;
}
export interface BookEntry {
  id: string;
  date: string;
  kind: BookKind;
  title: string;
  items: BookItem[];
  /** СТО, магазин чи склад. */
  where: string | null;
  sum: number | null;
  cur: string;
  km: number | null;
  /** Пробіг не з того самого дня, а з найближчого запису. */
  kmNear: boolean;
}
const sign = (c: string) => (c === "UAH" ? "₴" : c === "EUR" ? "€" : c);
const r2 = (n: number) => Math.round(n * 100) / 100;
/** «ТО», «ТО-2», «техобслуговування» окремим словом, а не частина іншого («авТО»). */
const SERVICE = /(^|[^\p{L}\p{N}])ТО(?![\p{L}])|техобслуг|технічне обслуг/iu;
const NEAR_DAYS = 10;

type BookData = Pick<AppData, "everyExpense" | "events" | "tireEvents" | "tires" | "problems" | "changeLog" | "handovers">;

/** Відомі покази одометра: з правок пробігу, передач і заміни шин. */
export function odometerReadings(v: Vehicle, d: BookData) {
  const out: { date: string; km: number }[] = [];
  const add = (date: string, km: unknown) => Number(km) > 0 && out.push({ date, km: Number(km) });
  if (v.kind !== "truck") return out;
  for (const c of d.changeLog) if (c.entity_id === v.id && c.field === "odometer_km") add(todayKyiv(new Date(c.at)), c.new_value);
  for (const h of d.handovers) if (h.vehicle_id === v.id && h.status !== "pending" && h.status !== "rejected") add(h.handed_on, h.odometer_km);
  for (const e of d.tireEvents) if (e.vehicle_id === v.id) add(e.date, e.odometer_km);
  return out;
}

export function kmAt(readings: { date: string; km: number }[], date: string): { km: number | null; near: boolean } {
  let best: { gap: number; km: number } | null = null;
  for (const r of readings) {
    const gap = Math.abs(daysBetween(date, r.date));
    if (gap <= NEAR_DAYS && (!best || gap < best.gap || (gap === best.gap && r.km > best.km))) best = { gap, km: r.km };
  }
  return { km: best?.km ?? null, near: Boolean(best && best.gap > 0) };
}

const clean = (s: string) => s.replace(/^Зі складу:\s*/i, "").trim();

/** Усі записи машини від найстарішого, як у паперовій книжці. */
export function bookEntries(v: Vehicle, d: BookData): BookEntry[] {
  const readings = odometerReadings(v, d);
  const out: BookEntry[] = [];
  const push = (e: Omit<BookEntry, "km" | "kmNear">, exact?: number | null) => {
    const at = exact ? { km: exact, near: false } : kmAt(readings, e.date);
    out.push({ ...e, km: at.km, kmNear: at.near });
  };

  // Витрати: один наряд чи рахунок — один запис. Видане зі складу одного дня теж разом.
  const groups = new Map<string, Expense[]>();
  for (const e of d.everyExpense) {
    if (e.vehicle_id !== v.id || !["repair", "parts", "tires"].includes(e.category)) continue;
    const from = e.source === "stock" ? `stock:${e.category}` : (e.external_id ?? e.inbox_id ?? e.id);
    const key = `${from}|${e.spent_on}|${e.currency}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const wheelDays = new Map<string, typeof d.tireEvents>();
  for (const e of d.tireEvents) if (e.vehicle_id === v.id && e.kind !== "tread") wheelDays.set(e.date, [...(wheelDays.get(e.date) ?? []), e]);

  const place = new Map(wheelPositions(v).map((p) => [p.code, p.label]));
  const wheelItems = (day: typeof d.tireEvents): BookItem[] =>
    [...day]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((e) => ({ text: `${place.get(e.position) ?? e.position}: ${TIRE_EVENT[e.kind].toLowerCase()}${e.note ? `, ${e.note}` : ""}`, sum: null }));

  for (const [key, g] of groups) {
    const first = g[0];
    const stock = first.source === "stock";
    const texts = g.map((e) => clean(e.description ?? "") || EXPENSE_CATEGORY[e.category]);
    // «Наряд 1234: заміна колодок» — спільний початок стає назвою запису.
    const head = texts[0].includes(": ") ? texts[0].split(": ")[0] : "";
    const shared = g.length > 1 && head && texts.every((t) => t.startsWith(`${head}: `));
    const wheels = g.every((e) => e.category === "tires");
    const day = wheels ? wheelDays.get(first.spent_on) : undefined;
    if (day) wheelDays.delete(first.spent_on);
    const kind: BookKind = wheels ? "tires" : texts.some((t) => SERVICE.test(t)) ? "service" : g.some((e) => e.category === "repair") ? "repair" : "parts";
    const named = shared && !g.some((e) => e.supplier === head);
    const title = g.length === 1 ? texts[0] : named ? head : shared ? "Роботи й запчастини" : stock ? "Встановлено зі складу" : `${BOOK_KIND[kind]}: ${g.length} поз.`;
    push(
      {
        id: key, date: first.spent_on, kind, title, cur: sign(first.currency), sum: expenseTotal(g),
        where: [...new Set(g.map((e) => e.supplier).filter(Boolean))].join(", ") || (stock ? "зі складу" : null),
        items: [...(g.length > 1 ? g.map((e, i) => ({ text: shared ? texts[i].slice(head.length + 2) : texts[i], sum: Number(e.amount) })) : []), ...(day ? wheelItems(day) : [])],
      },
      day?.find((e) => e.odometer_km)?.odometer_km,
    );
  }
  for (const [date, day] of wheelDays) {
    const items = wheelItems(day);
    push({ id: `wheels:${date}`, date, kind: "tires", title: items.length === 1 ? items[0].text : "Роботи з шинами", items: items.length === 1 ? [] : items, where: null, sum: null, cur: "" }, day.find((e) => e.odometer_km)?.odometer_km);
  }

  for (const e of d.events) {
    if (e.vehicle_id !== v.id || !e.done || (e.kind !== "repair" && e.kind !== "service")) continue;
    push({ id: `event:${e.id}`, date: e.ends_on ?? e.starts_on, kind: e.kind, title: e.title, items: e.notes ? [{ text: e.notes, sum: null }] : [], where: null, sum: null, cur: "" });
  }
  for (const p of d.problems) {
    if (p.status !== "resolved" || !problemUnits(p).includes(v.id)) continue;
    const date = todayKyiv(new Date(p.resolved_at ?? p.created_at));
    push({ id: `problem:${p.id}`, date, kind: "problem", title: p.text, items: p.resolution ? [{ text: `Зроблено: ${p.resolution}`, sum: null }] : [], where: null, sum: null, cur: "" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

export const filterBook = (list: BookEntry[], o: BookOptions) => list.filter((e) => o.kinds.includes(e.kind) && (!o.from || e.date >= o.from) && (!o.to || e.date <= o.to));

/** Сума по кожній валюті окремо. */
export function bookTotals(list: BookEntry[]): { cur: string; sum: number }[] {
  const map = new Map<string, number>();
  for (const e of list) if (e.sum) map.set(e.cur, r2((map.get(e.cur) ?? 0) + e.sum));
  return [...map].map(([cur, sum]) => ({ cur, sum }));
}

export function bookFacts(v: Vehicle, d: AppData): [string, string][] {
  const truck = v.kind === "truck";
  const pair = truck ? (v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined) : d.truckByTrailer.get(v.id);
  const km = (n: number) => `${n.toLocaleString("uk-UA")} км`;
  return (
    [
      ["Марка, модель", [v.make, v.model].filter(Boolean).join(" ")],
      ["Рік", v.year],
      ["VIN", v.vin],
      ["Колір", v.color],
      ["Потужність", truck && v.power_hp ? `${v.power_hp} к.с.` : null],
      ["Баки", truck ? [v.tank1_l, v.tank2_l].filter(Boolean).map((x) => `${x} л`).join(" + ") : null],
      ["Осей", truck ? null : v.axles],
      ["З'єднання", !truck && v.coupling ? COUPLING[v.coupling] : null],
      ["Власник", d.owners.length > 1 ? d.owners.find((o) => o.id === v.owner_id)?.name : null],
      [truck ? "Причіп зараз" : "Фура зараз", pair ? vehicleName(pair) : null],
      ["Пробіг", truck && v.odometer_km ? km(v.odometer_km) : null],
      ["Наступне ТО", truck && v.next_service_km ? `на ${km(v.next_service_km)}` : null],
    ] as [string, unknown][]
  )
    .filter(([, x]) => x !== null && x !== undefined && x !== "")
    .map(([k, x]) => [k, String(x)]);
}

/** Що зараз стоїть на колесах. */
export function bookWheels(v: Vehicle, d: BookData) {
  const on = d.tires.filter((t) => t.vehicle_id === v.id && t.status === "on" && t.kind !== "rim");
  return wheelPositions(v).flatMap((p) => {
    const t = on.find((x) => x.position === p.code);
    return t ? [{ place: p.label, tire: tireTitle(t), since: t.installed_on, km: v.kind === "truck" ? tireKm(t, v) || null : null, tread: t.tread_mm }] : [];
  });
}

export function periodLabel(o: BookOptions) {
  if (!o.from && !o.to) return "за весь час";
  return [o.from && `з ${formatDate(o.from)}`, o.to && `до ${formatDate(o.to)}`].filter(Boolean).join(" ");
}

/** Та сама книжка в Excel: записи, дані машини, шини. */
export function bookReport(v: Vehicle, d: AppData, o: BookOptions): Report {
  const list = filterBook(bookEntries(v, d), o);
  const truck = v.kind === "truck";
  const rows: ReportSheet["rows"] = [];
  const strong: number[] = [];
  const line = (n: number | null, date: string | null, km: string | number | null, kind: string | null, text: string, where: string | null, sum: number | null, cur: string | null) =>
    rows.push([n, date, ...(truck ? [km] : []), kind, text, where, ...(o.prices ? [sum, cur] : [])]);
  let n = 0;
  for (const e of list) {
    strong.push(rows.length);
    line(++n, formatDate(e.date), e.km && e.kmNear ? `≈ ${e.km.toLocaleString("uk-UA")}` : e.km, BOOK_KIND[e.kind], e.title, e.where, e.sum, e.sum ? e.cur : null);
    for (const i of e.items) line(null, null, null, null, `   • ${i.text}${o.prices && i.sum ? `: ${i.sum.toLocaleString("uk-UA")} ${e.cur}` : ""}`, null, null, null);
  }
  if (o.prices)
    for (const t of bookTotals(list)) {
      strong.push(rows.length);
      rows.push(["Разом", null, ...(truck ? [null] : []), null, null, null, t.sum, t.cur]);
    }
  const wheels = bookWheels(v, d);
  return {
    title: `Технічна книжка ${vehicleName(v)}`,
    file: `tehknyzhka-${v.plate.replace(/[^\p{L}\p{N}]+/gu, "")}-${d.today}`,
    sheets: [
      {
        name: "Записи", rows, strong,
        columns: [{ header: "№", width: 8 }, { header: "Дата", width: 12 }, ...(truck ? [{ header: "Пробіг, км", width: 13 }] : []), { header: "Вид", width: 18 }, { header: "Що зроблено", width: 64 }, { header: "Де", width: 26 }, ...(o.prices ? [{ header: "Сума", width: 14, money: true }, { header: "Валюта", width: 8 }] : [])],
      },
      { name: truck ? "Фура" : "Причіп", columns: [{ header: "Дані", width: 22 }, { header: "", width: 40 }], rows: [["Номер", vehicleName(v)], ...bookFacts(v, d), ["Записи", periodLabel(o)]] },
      ...(wheels.length ? [{ name: "Шини зараз", columns: [{ header: "Місце", width: 30 }, { header: "Шина", width: 42 }, { header: "Встановлено", width: 13 }, ...(truck ? [{ header: "Пройшла, км", width: 13 }] : []), { header: "Протектор, мм", width: 15 }], rows: wheels.map((w) => [w.place, w.tire, w.since ? formatDate(w.since) : null, ...(truck ? [w.km] : []), w.tread]) }] : []),
    ],
  };
}
