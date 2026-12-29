import { inMonth } from "./domain";
import type { Act, ActLineRow, Driver, Handover, KmReport, LedgerEntry, LedgerKind, PayslipLine, PayTemplate, Vehicle } from "./types";

export const LEDGER_KIND: Record<LedgerKind, { label: string; sign: 1 | -1 | 0; hint: string }> = {
  km_pay: { label: "За км", sign: 1, hint: "нараховано при закритті місяця" },
  reimburse: { label: "Водій заплатив", sign: 1, hint: "водій заплатив за фірму, фірма повертає" },
  bonus: { label: "Доплата", sign: 1, hint: "премія, мийка, інше на користь водія" },
  advance: { label: "Видано водію", sign: -1, hint: "аванс, готівка на дорогу" },
  deduction: { label: "З водія", sign: -1, hint: "штраф, ремонт з вини водія" },
  payout: { label: "Виплачено", sign: -1, hint: "виплачена зарплата" },
  correction: { label: "Виправлення", sign: 0, hint: "+ або − для виправлення помилки" },
};

/** Знак суми за видом запису: аванс і штраф завжди мінус, доплата завжди плюс. */
export function signedAmount(kind: LedgerKind, amount: number) {
  const s = LEDGER_KIND[kind].sign;
  const a = Math.abs(amount);
  return s === 0 ? amount : s * a;
}

/**
 * Чи впливає запис на рахунок: лише затверджені. «Заплатив за свій рахунок»
 * і вже компенсовані на місці — ні, бо фірма водію нічого не винна.
 */
export function counts(e: LedgerEntry) {
  return e.status === "approved" && !(e.kind === "reimburse" && (e.payer === "driver" || e.compensated_at));
}

/** Водій заплатив за фірму, а гроші йому ще не віддали. */
export const awaitingCompensation = (e: LedgerEntry) =>
  e.kind === "reimburse" && e.status === "approved" && e.payer === "company" && !e.compensated_at;

/**
 * Км водія зі скрінів програми: затверджені звіти за місяць. Якщо вони є,
 * розрахунок іде по них, а не по актах (кожен водій шле свій скрін).
 */
export function screenKm(reports: KmReport[], driverId: string, month: string) {
  const mine = reports.filter((r) => r.driver_id === driverId && r.month === month && r.status === "approved");
  return mine.length ? r2(mine.reduce((s, r) => s + Number(r.km), 0)) : null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Баланс водія: скільки фірма винна йому (+) чи він фірмі (−). До дати `before` (не включно), якщо задано. */
export function balance(entries: LedgerEntry[], driverId: string, before?: string) {
  return r2(
    entries
      .filter((e) => e.driver_id === driverId && counts(e) && (!before || e.on_date < before))
      .reduce((s, e) => s + Number(e.amount), 0),
  );
}

/**
 * Хто був на фурі в цей день: остання передача до цієї дати. Якщо передач ще
 * не було — ті, хто здав її в першій наступній передачі, а без них теперішній екіпаж.
 */
export function crewOnDate(vehicle: Vehicle, handovers: Handover[], date: string): string[] {
  const mine = handovers
    .filter((h) => h.vehicle_id === vehicle.id && h.status !== "pending" && h.status !== "rejected")
    .sort((a, b) => (a.handed_on < b.handed_on ? -1 : a.handed_on > b.handed_on ? 1 : 0));
  const last = mine.filter((h) => h.handed_on <= date).at(-1);
  if (last) return last.to_driver_ids;
  const next = mine[0]?.from_driver_ids;
  if (next?.length) return next;
  return [vehicle.current_driver_id, vehicle.second_driver_id].filter((x): x is string => Boolean(x));
}

/**
 * Км водія за місяць з актів замовника. Кожен рядок акту з датою йде тому,
 * хто був на фурі того дня; якщо водіїв двоє — км ділиться навпіл.
 */
export function driverKm(
  driverId: string,
  month: string,
  data: { acts: Act[]; actLines: ActLineRow[]; allVehicles: Vehicle[]; handovers: Handover[] },
) {
  const vById = new Map(data.allVehicles.map((v) => [v.id, v]));
  const acts = new Map(data.acts.filter((a) => a.vehicle_id && a.status !== "rejected" && a.status !== "review").map((a) => [a.id, a]));
  const trips: { date: string; route: string; km: number; vehicle_id: string }[] = [];
  for (const l of data.actLines) {
    if (l.kind !== "km") continue;
    const act = acts.get(l.act_id);
    if (!act) continue;
    const date = l.date_from ?? act.period_from ?? act.period_to;
    if (!date || !inMonth(date, month)) continue;
    const v = vById.get(act.vehicle_id!);
    if (!v) continue;
    const crew = crewOnDate(v, data.handovers, date);
    if (!crew.includes(driverId)) continue;
    trips.push({ date, route: l.route, km: r2(Number(l.qty) / crew.length), vehicle_id: v.id });
  }
  return { km: r2(trips.reduce((s, t) => s + t.km, 0)), trips: trips.sort((a, b) => a.date.localeCompare(b.date)) };
}

/** Три шаблони, з яких починаємо. Їх можна змінити або додати свої на сторінці «Зарплата». */
export const DEFAULT_PAY_TEMPLATES: PayTemplate[] = [
  { id: "np", name: "З бронюванням від Нової пошти", km_rate: 6.5, monthly_deduction: 0, np_offset: true, note: "Пошта платить частину зарплати сама: водій шле суму і скрін, ми віднімаємо", sort: 1 },
  { id: "other", name: "Бронювання не від НП", km_rate: 7, monthly_deduction: 15_500, np_offset: false, note: "Від км віднімаємо фіксовану суму за місяць", sort: 2 },
  { id: "own", name: "Зі своїм бронюванням", km_rate: 7.5, monthly_deduction: 0, np_offset: false, note: "Просто ставка за км", sort: 3 },
];

/**
 * Шаблони з бази, а якщо таблиці ще немає чи вона порожня — стандартні три.
 * Партнер починає з порожнього списку: наші ставки йому не показуємо.
 */
export const withDefaults = (rows: PayTemplate[] | null | undefined, org = "main") =>
  (rows?.length ? rows : org === "main" ? DEFAULT_PAY_TEMPLATES : []).map((t) => ({ ...t, km_rate: Number(t.km_rate), monthly_deduction: Number(t.monthly_deduction ?? 0) })).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "uk"));

export interface PayTerms {
  template: PayTemplate | null;
  rate: number | null;
  deduction: number;
  npOffset: boolean;
  /** Ставка чи відрахування свої, не з шаблону. */
  custom: boolean;
}

/** Як рахувати зарплату водію: його шаблон і, якщо задано, своя ставка чи своє відрахування. */
export function payTerms(driver: Driver, templates: PayTemplate[] = []): PayTerms {
  const template = templates.find((t) => t.id === driver.pay_template_id) ?? null;
  const ownRate = driver.km_rate != null ? Number(driver.km_rate) : null;
  const ownDed = driver.pay_deduction != null ? Number(driver.pay_deduction) : null;
  if (!template) return { template: null, rate: ownRate, deduction: ownDed ?? 0, npOffset: false, custom: false };
  return {
    template,
    rate: ownRate ?? Number(template.km_rate),
    deduction: ownDed ?? Number(template.monthly_deduction ?? 0),
    npOffset: Boolean(template.np_offset),
    custom: (ownRate != null && ownRate !== Number(template.km_rate)) || (ownDed != null && ownDed !== Number(template.monthly_deduction ?? 0)),
  };
}

/** Скільки Нова пошта виплатила водію сама за місяць: із затверджених звітів км. */
export function npPaid(reports: KmReport[], driverId: string, month: string) {
  return r2(reports.filter((r) => r.driver_id === driverId && r.month === month && r.status === "approved").reduce((s, r) => s + Number(r.np_paid ?? 0), 0));
}

export const NP_PAID_TEXT = "Нова пошта виплатила напряму";
export const FIXED_TEXT = "Фіксоване відрахування";

export interface PayslipDraft {
  driver_id: string;
  month: string;
  km: number;
  km_rate: number | null;
  km_pay: number;
  opening: number;
  plus: number;
  minus: number;
  closing: number;
  lines: PayslipLine[];
  pending: number;
  /** Звідки км: таблиці замовника (акти) чи скріни водія. */
  km_source: "acts" | "screens";
  /** Шаблон зарплати водія. */
  template_name: string | null;
  /** Фіксоване відрахування за місяць. */
  deduction: number;
  /** Нова пошта виплатила сама. */
  np_paid: number;
  /** За км після відрахувань: те, що за роботу місяця маємо заплатити ми. */
  net_pay: number;
}

/**
 * Розрахунковий лист: залишок з минулих місяців + нараховано за км +
 * усі плюси й мінуси місяця = до виплати.
 */
export function draftPayslip(
  driver: Driver,
  month: string,
  data: { ledger: LedgerEntry[]; acts: Act[]; actLines: ActLineRow[]; allVehicles: Vehicle[]; handovers: Handover[]; kmReports?: KmReport[]; payTemplates?: PayTemplate[] },
): PayslipDraft {
  const start = `${month}-01`;
  const opening = balance(data.ledger, driver.id, start);
  const mine = data.ledger.filter((e) => e.driver_id === driver.id && inMonth(e.on_date, month));
  const alreadyKm = mine.some((e) => e.kind === "km_pay" && counts(e));
  const fromScreens = screenKm(data.kmReports ?? [], driver.id, month);
  const km = fromScreens ?? driverKm(driver.id, month, data).km;
  const terms = payTerms(driver, data.payTemplates);
  const rate = terms.rate;
  const kmPay = alreadyKm ? r2(mine.filter((e) => e.kind === "km_pay" && counts(e)).reduce((s, e) => s + e.amount, 0)) : r2(km * (rate ?? 0));
  const lastDay = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
  // Відрахування додаються лише в попередній розрахунок; після закриття місяця вони вже записані в рахунок.
  const auto = (text: string) => r2(-mine.filter((e) => e.kind === "deduction" && e.source === "auto" && counts(e) && e.description === text).reduce((s, e) => s + Number(e.amount), 0));
  const deduction = alreadyKm ? auto(FIXED_TEXT) : km > 0 ? r2(terms.deduction) : 0;
  const np = alreadyKm ? auto(NP_PAID_TEXT) : terms.npOffset ? npPaid(data.kmReports ?? [], driver.id, month) : 0;
  const tpl = terms.template ? ` · ${terms.template.name}` : "";
  const lines: PayslipLine[] = [
    ...(alreadyKm ? [] : kmPay ? [{ date: lastDay, kind: "km_pay" as const, description: `${km.toLocaleString("uk-UA")} км${fromScreens != null ? " (скріни)" : ""} × ${rate} ₴${tpl}`, amount: kmPay }] : []),
    ...(deduction && !alreadyKm ? [{ date: lastDay, kind: "deduction" as const, description: FIXED_TEXT, amount: -deduction }] : []),
    ...(np && !alreadyKm ? [{ date: lastDay, kind: "deduction" as const, description: NP_PAID_TEXT, amount: -np }] : []),
    ...mine.filter(counts).map((e) => ({ date: e.on_date, kind: e.kind, description: e.description ?? LEDGER_KIND[e.kind].label, amount: Number(e.amount) })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const plus = r2(lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0));
  const minus = r2(lines.filter((l) => l.amount < 0).reduce((s, l) => s + l.amount, 0));
  return {
    driver_id: driver.id,
    month,
    km,
    km_rate: rate,
    km_pay: kmPay,
    opening,
    plus,
    minus,
    closing: r2(opening + plus + minus),
    lines,
    pending: mine.filter((e) => e.status === "pending").length + (data.kmReports ?? []).filter((r) => r.driver_id === driver.id && r.month === month && r.status === "pending").length,
    km_source: fromScreens != null ? "screens" : "acts",
    template_name: terms.template?.name ?? null,
    deduction,
    np_paid: np,
    net_pay: r2(kmPay - deduction - np),
  };
}

/** Місяць дати: "2026-12-15" → "2026-12". */
export const monthOf = (date: string) => date.slice(0, 7);

/** Чи закритий місяць, у який потрапляє дата. */
export function isClosed(closedMonths: string[], date: string) {
  return closedMonths.includes(monthOf(date));
}
