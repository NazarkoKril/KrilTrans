import { daysBetween, formatDate, formatMoney, inMonth, serviceQueue, vehicleName } from "./domain";
import type {
  Act,
  CalendarEvent,
  DocumentRecord,
  Driver,
  Expense,
  InboxMail,
  Handover,
  TireRequest,
  KmReport,
  LedgerEntry,
  Part,
  Tire,
  TireEvent,
  Vehicle,
  VehicleProblem,
} from "./types";
import { isLow } from "./parts";
import { PROBLEM_SCOPE, problemUnits } from "./problems";
import { MIN_TREAD_MM, openProblem, TIRE_EVENT, wheelPositions } from "./tires";

// ---------- дублі чеків ----------

/** Два записи схожі на один і той самий чек: та сама машина, та сама сума, дати поруч. */
export function isDuplicatePair(a: Expense, b: Expense, days = 3) {
  return (
    a.id !== b.id &&
    a.vehicle_id === b.vehicle_id &&
    a.currency === b.currency &&
    Math.abs(Number(a.amount) - Number(b.amount)) < 0.01 &&
    Number(a.amount) > 0 &&
    Math.abs(daysBetween(a.spent_on, b.spent_on)) <= days
  );
}

/** Групи можливих дублів. Пари, які людина позначила «не дубль», не показуємо. */
export function findDuplicates(expenses: Expense[], days = 3): Expense[][] {
  const sorted = [...expenses].sort((a, b) => a.spent_on.localeCompare(b.spent_on));
  const seen = new Set<string>();
  const groups: Expense[][] = [];
  for (const e of sorted) {
    if (seen.has(e.id)) continue;
    const group = [e, ...sorted.filter((o) => !seen.has(o.id) && isDuplicatePair(e, o, days))];
    if (group.length < 2) continue;
    // «Не дубль» ставиться на всю групу; нова така сама сума знову підніме питання.
    if (group.filter((x) => !x.dup_ok).length <= 1) continue;
    group.forEach((x) => seen.add(x.id));
    groups.push(group);
  }
  return groups;
}

// ---------- борги постачальникам ----------

export function supplierOf(e: Expense) {
  return e.supplier?.trim() || e.description?.split(":")[0]?.trim() || "Без постачальника";
}

/** Неоплачені рахунки, згруповані за постачальником, найбільший борг зверху. */
export function debtsBySupplier(expenses: Expense[]) {
  const map = new Map<string, { supplier: string; total: number; currency: string; items: Expense[]; oldest: string }>();
  for (const e of expenses.filter((x) => x.unpaid)) {
    const key = `${supplierOf(e)}|${e.currency}`;
    const g = map.get(key) ?? { supplier: supplierOf(e), total: 0, currency: e.currency, items: [], oldest: e.spent_on };
    g.total = Math.round((g.total + Number(e.amount)) * 100) / 100;
    g.items.push(e);
    if (e.spent_on < g.oldest) g.oldest = e.spent_on;
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

// ---------- без документа ----------

/** Чи є підтвердження витрати. Позначку «без документа» ставить програма, коли чек не додали. */
export function hasDocument(e: Expense) {
  return !e.no_document;
}

/** Підсумок «без документів» за місяць, по гаманцях. */
export function noDocumentSummary(expenses: Expense[], month: string) {
  const list = expenses.filter((e) => inMonth(e.spent_on, month) && !hasDocument(e));
  const byWallet = new Map<string, number>();
  for (const e of list) {
    const w = e.wallet?.trim() || "не вказано";
    byWallet.set(w, Math.round(((byWallet.get(w) ?? 0) + Number(e.amount)) * 100) / 100);
  }
  return {
    count: list.length,
    total: Math.round(list.reduce((s, e) => s + Number(e.amount), 0) * 100) / 100,
    byWallet: [...byWallet.entries()].sort((a, b) => b[1] - a[1]),
    list,
  };
}

// ---------- сповіщення ----------

export type AlertLevel = "danger" | "warn" | "info";

export interface Alert {
  id: string;
  level: AlertLevel;
  group: string;
  title: string;
  detail?: string;
  href: string;
}

export interface AlertInput {
  today: string;
  vehicles: Vehicle[];
  allVehicles: Vehicle[];
  drivers: Driver[];
  documents: DocumentRecord[];
  expenses: Expense[];
  acts: Act[];
  inbox: InboxMail[];
  events: CalendarEvent[];
  ledger?: LedgerEntry[];
  tires?: Tire[];
  tireEvents?: TireEvent[];
  problems?: VehicleProblem[];
  kmReports?: KmReport[];
  handovers?: Handover[];
  tireRequests?: TireRequest[];
  parts?: Part[];
}

const LEVEL_ORDER: Record<AlertLevel, number> = { danger: 0, warn: 1, info: 2 };

/**
 * Усе, що потребує уваги, одним списком. Рахується щоразу з даних, тому
 * нагадування в програмі працюють без Telegram і нічого не коштують.
 */
export function buildAlerts(d: AlertInput): Alert[] {
  const out: Alert[] = [];
  const vById = new Map(d.allVehicles.map((v) => [v.id, v]));
  const drById = new Map(d.drivers.map((x) => [x.id, x]));

  for (const p of (d.problems ?? []).filter((x) => x.status === "open")) {
    const units = problemUnits(p);
    out.push({
      id: `prob-${p.id}`,
      level: "danger",
      group: "Проблеми",
      title: `${units.map((id) => vehicleName(vById.get(id))).join(" + ") || "Машина"}: ${p.text}`,
      detail: [PROBLEM_SCOPE[p.scope], p.driver_id ? drById.get(p.driver_id)?.full_name : null, p.can_drive === false ? "стоїть" : p.can_drive ? "їде далі" : null].filter(Boolean).join(" · "),
      href: `/fleet/${units[0] ?? ""}#problems`,
    });
  }

  for (const doc of d.documents) {
    if (doc.archived_at || !doc.expires_on) continue;
    const left = daysBetween(d.today, doc.expires_on);
    if (left > 14) continue;
    const owner = doc.vehicle_id ? vehicleName(vById.get(doc.vehicle_id)) : drById.get(doc.driver_id!)?.full_name ?? "?";
    out.push({
      id: `doc-${doc.id}`,
      level: left < 0 ? "danger" : left <= 7 ? "warn" : "info",
      group: "Документи",
      title: `${owner}: ${doc.doc_type}`,
      detail: left < 0 ? `прострочено з ${formatDate(doc.expires_on)}` : left === 0 ? "закінчується сьогодні" : `до ${formatDate(doc.expires_on)}, ${left} дн.`,
      href: doc.vehicle_id ? `/fleet/${doc.vehicle_id}?tab=documents` : `/drivers/${doc.driver_id}`,
    });
  }

  for (const { vehicle: v, left } of serviceQueue(d.vehicles)) {
    if (left > 1000) continue;
    out.push({
      id: `to-${v.id}`,
      level: left <= 0 ? "danger" : "warn",
      group: "ТО",
      title: `${vehicleName(v)}: ТО`,
      detail: left <= 0 ? `прострочено на ${(-left).toLocaleString("uk-UA")} км` : `через ${left.toLocaleString("uk-UA")} км`,
      href: `/fleet/${v.id}`,
    });
  }

  for (const r of (d.kmReports ?? []).filter((x) => x.status === "pending")) {
    out.push({
      id: `km-${r.id}`,
      level: "warn",
      group: "Погодження",
      title: `${drById.get(r.driver_id)?.full_name ?? "Водій"}: ${Number(r.km).toLocaleString("uk-UA")} км зі скріну`,
      detail: `за ${r.month}${r.note ? ` · ${r.note}` : ""}`,
      href: "/payroll#approvals",
    });
  }

  for (const e of d.events.filter((x) => x.status === "pending")) {
    out.push({
      id: `vac-${e.id}`,
      level: "warn",
      group: "Погодження",
      title: `${drById.get(e.driver_id ?? "")?.full_name ?? "Водій"} просить відпустку`,
      detail: `${formatDate(e.starts_on)} – ${formatDate(e.ends_on)}${e.notes ? ` · ${e.notes}` : ""}`,
      href: "/payroll#approvals",
    });
  }
  for (const r of (d.tireRequests ?? []).filter((x) => x.status === "pending")) {
    out.push({
      id: `tr-${r.id}`,
      level: "warn",
      group: "Погодження",
      title: `${drById.get(r.driver_id ?? "")?.full_name ?? "Водій"} замінив ${r.positions.length} кол. на ${vehicleName(vById.get(r.vehicle_id))}`,
      detail: `${[r.brand, r.size, r.year].filter(Boolean).join(" ")}${r.is_new ? " · нові" : ""}`,
      href: "/payroll#approvals",
    });
  }
  for (const h of (d.handovers ?? []).filter((x) => x.status === "pending")) {
    out.push({
      id: `ho-${h.id}`,
      level: "warn",
      group: "Погодження",
      title: `Водій передає ${vehicleName(vById.get(h.vehicle_id))}`,
      detail: `${h.from_driver_ids.map((x) => drById.get(x)?.full_name).join(", ")} → ${h.to_driver_ids.map((x) => drById.get(x)?.full_name).join(", ") || "кому — не вказано"} · ${h.odometer_km?.toLocaleString("uk-UA") ?? "—"} км`,
      href: "/payroll#approvals",
    });
  }

  for (const e of (d.ledger ?? []).filter((x) => x.no_receipt === "later" && x.status !== "rejected" && !x.receipt_path)) {
    if (daysBetween(e.on_date, d.today) < 1) continue;
    out.push({
      id: `rcpt-${e.id}`,
      level: "warn",
      group: "Чеки",
      title: `${drById.get(e.driver_id)?.full_name ?? "Водій"} обіцяв дослати чек`,
      detail: `${e.description ?? ""} · ${formatMoney(Number(e.amount), e.currency)} · з ${formatDate(e.on_date)}`,
      href: `/drivers/${e.driver_id}?tab=pay`,
    });
  }

  for (const x of d.drivers.filter((x) => x.requested_vehicle_id)) {
    out.push({
      id: `req-${x.id}`,
      level: "warn",
      group: "Екіпаж",
      title: `${x.full_name} каже, що він на ${vehicleName(vById.get(x.requested_vehicle_id!))}`,
      detail: "Підтвердіть, змінивши екіпаж фури",
      href: `/fleet/${x.requested_vehicle_id}`,
    });
  }

  for (const e of (d.ledger ?? []).filter((x) => x.status === "pending")) {
    out.push({
      id: `led-${e.id}`,
      level: "warn",
      group: "Погодження",
      title: `${drById.get(e.driver_id)?.full_name ?? "Водій"}: ${formatMoney(Number(e.amount), e.currency)}`,
      detail: `${e.description ?? "витрата"}${e.vehicle_id ? ` · ${vehicleName(vById.get(e.vehicle_id))}` : ""}`,
      href: "/payroll#approvals",
    });
  }

  for (const v of d.allVehicles) {
    for (const p of wheelPositions(v)) {
      const e = openProblem(d.tireEvents ?? [], v.id, p.code);
      if (!e) continue;
      out.push({ id: `tire-${v.id}-${p.code}`, level: "warn", group: "Шини", title: `${vehicleName(v)}: ${TIRE_EVENT[e.kind].toLowerCase()}`, detail: `${p.label}${e.by ? ` · ${e.by}` : ""}${e.note ? ` · ${e.note}` : ""}`, href: `/fleet/${v.id}?tab=tires&pos=${p.code}` });
    }
  }
  const worn = (d.tires ?? []).filter((t) => t.status === "on" && t.kind !== "rim" && t.tread_mm != null && t.tread_mm < MIN_TREAD_MM);
  for (const t of worn) {
    const v = vById.get(t.vehicle_id!);
    if (!v) continue;
    out.push({ id: `tread-${t.id}`, level: "info", group: "Шини", title: `${vehicleName(v)}: протектор ${t.tread_mm} мм`, detail: wheelPositions(v).find((p) => p.code === t.position)?.label, href: `/fleet/${v.id}?tab=tires&pos=${t.position}` });
  }

  for (const a of d.acts.filter((x) => x.status === "review")) {
    out.push({
      id: `act-${a.id}`,
      level: "warn",
      group: "Акти",
      title: `Акт ${a.plate ?? ""} треба перевірити`,
      detail: a.issues[0],
      href: `/expenses?act=${a.id}#acts`,
    });
  }

  for (const m of d.inbox.filter((x) => x.status === "review")) {
    out.push({
      id: `mail-${m.id}`,
      level: "warn",
      group: "Вхідні",
      title: m.supplier ?? m.subject ?? "Лист без теми",
      detail: "треба рознести по машинах",
      href: `/inbox?open=${m.id}#mail-${m.id}`,
    });
  }

  for (const group of findDuplicates(d.expenses)) {
    const e = group[0];
    out.push({
      id: `dup-${group.map((x) => x.id).join("-")}`,
      level: "warn",
      group: "Дублі чеків",
      title: `${e.vehicle_id ? vehicleName(vById.get(e.vehicle_id)) : "Загальні"}: ${formatMoney(Number(e.amount), e.currency)} × ${group.length}`,
      detail: group.map((x) => `${formatDate(x.spent_on)} ${x.description ?? ""}`.trim()).join(" · "),
      href: `/alerts#dup`,
    });
  }

  for (const debt of debtsBySupplier(d.expenses)) {
    const age = daysBetween(debt.oldest, d.today);
    out.push({
      id: `debt-${debt.supplier}-${debt.currency}`,
      level: age > 30 ? "warn" : "info",
      group: "Борги",
      title: `${debt.supplier}: ${formatMoney(debt.total, debt.currency)}`,
      detail: `${debt.items.length} рах., найстаріший від ${formatDate(debt.oldest)}`,
      href: "/expenses#debts",
    });
  }

  for (const e of d.events) {
    if (e.done) continue;
    const left = daysBetween(d.today, e.starts_on);
    if (left < 0 || left > 1) continue;
    out.push({
      id: `ev-${e.id}`,
      level: "info",
      group: "Календар",
      title: e.title,
      detail: `${left === 0 ? "сьогодні" : "завтра"}${e.vehicle_id ? ` · ${vehicleName(vById.get(e.vehicle_id))}` : ""}`,
      href: "/calendar",
    });
  }

  for (const v of d.vehicles.filter((x) => !x.current_driver_id && x.status !== "inactive")) {
    out.push({ id: `nodrv-${v.id}`, level: "info", group: "Екіпаж", title: `${vehicleName(v)} без водія`, href: `/fleet/${v.id}` });
  }

  // Склад: обов'язкові матеріали, яких лишилось на мінімумі або менше.
  for (const p of (d.parts ?? []).filter(isLow)) {
    out.push({
      id: `stock-${p.id}`,
      level: Number(p.qty) === 0 ? "danger" : "warn",
      group: "Склад",
      title: `${[p.name, p.spec].filter(Boolean).join(" ")}${p.brand ? ` · ${p.brand}` : ""}`,
      detail: `${Number(p.qty) === 0 ? "закінчилось" : `лишилось ${p.qty}`} з мінімуму ${p.min_qty} ${p.unit ?? "шт"}`,
      href: "/stock?view=min",
    });
  }

  return out.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}
