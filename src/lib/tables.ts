import { debtsBySupplier, hasDocument } from "./alerts";
import type { AppData } from "./data";
import { crewOf, daysBetween, daysLeftLabel, expenseTotal, expiryState, inMonth, revenueFor, vehicleName } from "./domain";
import { COUPLING, DRIVER_STATUS, EXPENSE_CATEGORY, VEHICLE_STATUS } from "./labels";
import { draftPayslip } from "./payroll";
import { openProblemsByUnit } from "./problems";
import type { CellValue, Report } from "./reports";
import { applyTable, configFromQuery, configToQuery, PRESETS, signers, toSheet, type TableCol, type TableRow, type TableSet } from "./table-config";
import type { DirectionId, DocumentRecord, Expense, Vehicle } from "./types";

const r2 = (n: number) => Math.round(n * 100) / 100;
const sign = (c: string) => (c === "UAH" ? "₴" : c === "EUR" ? "€" : c);
export const monthParam = (m: string | null | undefined, today: string) => (m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : today.slice(0, 7));

/** Усі набори даних для конструктора. Беруться лише з loadAll, тож кожен кабінет бачить своє. */
export function tableSets(d: AppData, month: string): TableSet[] {
  const visible = (dir: string | null) => d.direction === "all" || dir === null || dir === d.direction;
  const ownerName = (id?: string | null) => d.owners.find((o) => o.id === id)?.name ?? null;
  const dirName = (id: DirectionId | null) => (id ? d.directionById.get(id)?.name ?? null : null);
  /** Чужий кабінет, з якого нам не дали гроші чи зарплату: порожньо, а не нуль. */
  const shares = (org: string | undefined, what: "share_money" | "share_pay") => !org || org === d.me.org || d.owners.find((o) => o.id === org)?.[what] === true;
  const open = openProblemsByUnit(d.problems);
  const problems = (v: Vehicle) => open.get(v.id)?.length ?? 0;

  const live = d.documents.filter((x) => !x.archived_at);
  const nearest = (docs: DocumentRecord[]) => docs.filter((x) => x.expires_on).sort((a, b) => a.expires_on!.localeCompare(b.expires_on!))[0];
  const docInfo = (docs: DocumentRecord[]): Record<string, CellValue> => {
    const n = nearest(docs);
    const out: Record<string, CellValue> = { doc_type: n?.doc_type ?? null, doc_until: n?.expires_on ?? null };
    for (const x of docs) if (x.expires_on && String(out[`d:${x.doc_type}`] ?? "") < x.expires_on) out[`d:${x.doc_type}`] = x.expires_on;
    return out;
  };
  const docCols = (ids: Set<string>): TableCol[] => [
    { key: "doc_type", label: "Найближчий документ", group: "Документи", width: 24 },
    { key: "doc_until", label: "Він діє до", group: "Документи", type: "date", width: 12 },
    ...[...new Set(live.filter((x) => x.expires_on && ids.has((x.vehicle_id ?? x.driver_id)!)).map((x) => x.doc_type))]
      .sort((a, b) => a.localeCompare(b, "uk"))
      .map((t): TableCol => ({ key: `d:${t}`, label: `${t}: до`, group: "Документи", type: "date", width: 16 })),
  ];

  // ---------- фури ----------
  const trucks = d.vehicles.filter((v) => visible(v.direction_id));
  const truckInfo = (v: Vehicle): Record<string, CellValue> => {
    const t = v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined;
    const crew = crewOf(v).map((id) => d.driverById.get(id)).filter((x) => x !== undefined);
    return {
      truck: vehicleName(v), plate: v.plate, alias: v.alias, make: [v.make, v.model].filter(Boolean).join(" ") || null, year: v.year, color: v.color, vin: v.vin,
      power: v.power_hp, tanks: (v.tank1_l ?? 0) + (v.tank2_l ?? 0) || null, status: VEHICLE_STATUS[v.status].label, direction: dirName(v.direction_id), notes: v.notes, problems: problems(v),
      drivers: crew.map((x) => x.full_name).join(", ") || null, phones: crew.map((x) => x.phone).filter(Boolean).join(", ") || null,
      trailer: t ? vehicleName(t) : null, trailer_make: t ? [t.make, t.model].filter(Boolean).join(" ") || null : null, trailer_year: t?.year ?? null, trailer_vin: t?.vin ?? null, trailer_owner: ownerName(t?.owner_id),
      owner: ownerName(v.owner_id),
      km: v.odometer_km, service: v.next_service_km, service_left: v.odometer_km != null && v.next_service_km != null ? v.next_service_km - v.odometer_km : null,
      ...docInfo(live.filter((x) => x.vehicle_id === v.id)),
    };
  };
  const truckCols: TableCol[] = [
    { key: "truck", label: "Фура", group: "Фура", width: 24 },
    { key: "plate", label: "Номер", group: "Фура", width: 13 },
    { key: "alias", label: "Назва", group: "Фура" },
    { key: "make", label: "Марка", group: "Фура", width: 18, pick: true },
    { key: "year", label: "Рік", group: "Фура", type: "num", width: 7 },
    { key: "color", label: "Колір", group: "Фура" },
    { key: "vin", label: "VIN", group: "Фура", width: 22 },
    { key: "power", label: "Потужність, к.с.", group: "Фура", type: "num" },
    { key: "tanks", label: "Баки, л", group: "Фура", type: "num" },
    { key: "status", label: "Статус", group: "Фура", pick: true },
    { key: "direction", label: "Напрямок", group: "Фура", pick: true },
    { key: "problems", label: "Відкритих проблем", group: "Фура", type: "num", sum: true },
    { key: "notes", label: "Нотатки", group: "Фура", width: 30 },
    { key: "drivers", label: "Водії", group: "Водії і власник", width: 32 },
    { key: "phones", label: "Телефони", group: "Водії і власник", width: 28 },
    { key: "owner", label: "Власник", group: "Водії і власник", width: 20, pick: true },
    { key: "trailer", label: "Причіп", group: "Причіп", width: 20 },
    { key: "trailer_make", label: "Марка причепа", group: "Причіп", width: 18 },
    { key: "trailer_year", label: "Рік причепа", group: "Причіп", type: "num", width: 11 },
    { key: "trailer_vin", label: "VIN причепа", group: "Причіп", width: 22 },
    { key: "trailer_owner", label: "Власник причепа", group: "Причіп", width: 20 },
    { key: "km", label: "Пробіг, км", group: "Пробіг і ТО", type: "num", width: 12 },
    { key: "service", label: "ТО на, км", group: "Пробіг і ТО", type: "num", width: 12 },
    { key: "service_left", label: "До ТО, км", group: "Пробіг і ТО", type: "num", width: 12 },
    ...docCols(new Set(trucks.map((v) => v.id))),
  ];

  // ---------- гроші по фурах ----------
  const isTires = (e: Expense) => e.category === "tires";
  const isRepair = (e: Expense) => e.category === "repair" || e.category === "parts";
  const moneyRows: TableRow[] = [];
  const dirs = d.directions.filter((x) => visible(x.id));
  const totals = dirs.map((dir) => {
    const expenses = d.expenses.filter((e) => e.direction_id === dir.id && inMonth(e.spent_on, month));
    const income = d.income.filter((x) => x.direction_id === dir.id && inMonth(x.period_to, month));
    const list = d.vehicles.filter((v) => (v.direction_id === dir.id || expenses.some((e) => e.vehicle_id === v.id) || income.some((x) => x.vehicle_id === v.id)) && shares(v.org_id, "share_money"));
    const cur = sign(dir.currency);
    const line = (es: Expense[], rev: number, km: number | null): Record<string, CellValue> => {
      const all = expenseTotal(es);
      const tires = expenseTotal(es.filter(isTires));
      const repair = expenseTotal(es.filter(isRepair));
      return { act_km: km, income: rev, tires, repair, other: r2(all - tires - repair), spent: all, profit: r2(rev - all), cur, money_dir: dir.name };
    };
    const used = new Set(list.flatMap((v) => [v.id, v.trailer_id]).filter(Boolean));
    for (const v of list) {
      const vi = income.filter((x) => x.vehicle_id === v.id);
      const es = expenses.filter((e) => e.vehicle_id === v.id || (e.vehicle_id && e.vehicle_id === v.trailer_id));
      moneyRows.push({ id: `${v.id}.${dir.id}`, cur, v: { ...truckInfo(v), ...line(es, revenueFor(vi, d.kmRates), r2(vi.reduce((s, x) => s + x.km, 0))) } });
    }
    const general = expenses.filter((e) => !e.vehicle_id || !used.has(e.vehicle_id));
    if (general.length) moneyRows.push({ id: `general.${dir.id}`, cur, v: { truck: "Загальні витрати", ...line(general, 0, null) } });
    const rev = revenueFor(income, d.kmRates);
    return { dir, cur, rev, spent: expenseTotal(expenses), km: r2(income.reduce((s, x) => s + x.km, 0)) };
  });
  const moneyCols: TableCol[] = [
    { key: "act_km", label: "Закрито км", group: "Гроші за місяць", type: "num", sum: true, width: 12 },
    { key: "income", label: "Дохід", group: "Гроші за місяць", type: "money", sum: true },
    { key: "tires", label: "Шини", group: "Гроші за місяць", type: "money", sum: true },
    { key: "repair", label: "Ремонт і запчастини", group: "Гроші за місяць", type: "money", sum: true, width: 22 },
    { key: "other", label: "Інше", group: "Гроші за місяць", type: "money", sum: true },
    { key: "spent", label: "Усі витрати", group: "Гроші за місяць", type: "money", sum: true },
    { key: "profit", label: "Прибуток", group: "Гроші за місяць", type: "money", sum: true },
    { key: "cur", label: "Валюта", group: "Гроші за місяць", width: 8 },
    { key: "money_dir", label: "Напрямок грошей", group: "Гроші за місяць", pick: true },
  ];

  // ---------- причепи ----------
  const trailers = d.trailers.filter((v) => visible(v.direction_id));
  const trailerRows = trailers.map((t): TableRow => {
    const truck = d.truckByTrailer.get(t.id);
    return {
      id: t.id,
      v: {
        trailer: vehicleName(t), plate: t.plate, make: [t.make, t.model].filter(Boolean).join(" ") || null, year: t.year, axles: t.axles, coupling: t.coupling ? COUPLING[t.coupling] : null, vin: t.vin, color: t.color,
        status: VEHICLE_STATUS[t.status].label, direction: dirName(t.direction_id), problems: problems(t), notes: t.notes, truck: truck ? vehicleName(truck) : "вільний",
        drivers: truck ? crewOf(truck).map((id) => d.driverById.get(id)?.full_name).filter(Boolean).join(", ") || null : null, owner: ownerName(t.owner_id),
        ...docInfo(live.filter((x) => x.vehicle_id === t.id)),
      },
    };
  });

  // ---------- водії ----------
  const truckOf = (id: string) => d.vehicles.find((v) => crewOf(v).some((x) => x === id || d.driverById.get(x)?.linked_driver_id === id));
  const driverRows = d.drivers.filter((x) => visible(x.direction_id)).map((x): TableRow => {
    const v = truckOf(x.id);
    const slip = shares(x.org_id, "share_pay") ? d.payslips.find((p) => p.driver_id === x.id && p.month === month) ?? draftPayslip(x, month, d.payData) : null;
    return {
      id: x.id,
      cur: "₴",
      v: {
        driver: x.full_name, phone: x.phone, status: DRIVER_STATUS[x.status].label, direction: dirName(x.direction_id), notes: x.notes,
        truck: v ? vehicleName(v) : null, trailer: v?.trailer_id ? vehicleName(d.vehicleById.get(v.trailer_id)) : null, owner: ownerName(v?.owner_id),
        pay_km: slip?.km ?? null, pay_rate: slip?.km_rate ?? null, pay_sum: slip?.km_pay ?? null, pay_left: slip?.closing ?? null,
        ...docInfo(live.filter((q) => q.driver_id === x.id)),
      },
    };
  });

  // ---------- витрати, борги ----------
  const scoped = d.expenses.filter((e) => visible(e.direction_id));
  const expenseRows = scoped.filter((e) => inMonth(e.spent_on, month)).map((e): TableRow => {
    const v = e.vehicle_id ? d.vehicleById.get(e.vehicle_id) : undefined;
    return {
      id: e.id,
      cur: sign(e.currency),
      v: {
        date: e.spent_on, unit: v ? vehicleName(v) : "загальні", category: EXPENSE_CATEGORY[e.category], what: e.description, supplier: e.supplier ?? null, wallet: e.wallet ?? null,
        paper: hasDocument(e) ? "є" : "без документа", paid: e.unpaid ? "в борг" : "оплачено", owner: ownerName(v?.owner_id), direction: dirName(e.direction_id), cur: sign(e.currency), amount: Number(e.amount),
      },
    };
  });
  const debts = debtsBySupplier(scoped);

  // ---------- загальні дані ----------
  const summary: TableRow[] = [];
  const fact = (section: string, name: string, value: number, unit: string) => summary.push({ id: `${section}.${name}.${unit}`, v: { section, name, value, unit } });
  fact("Автопарк", "Фур усього", trucks.length, "шт");
  for (const s of Object.keys(VEHICLE_STATUS) as (keyof typeof VEHICLE_STATUS)[]) {
    const n = trucks.filter((v) => v.status === s).length;
    if (n) fact("Автопарк", `Фури: ${VEHICLE_STATUS[s].label.toLowerCase()}`, n, "шт");
  }
  fact("Автопарк", "Причепів усього", trailers.length, "шт");
  fact("Автопарк", "Причепів без фури", trailers.filter((t) => !d.truckByTrailer.has(t.id)).length, "шт");
  fact("Автопарк", "Відкритих проблем", d.problems.filter((p) => p.status === "open").length, "шт");
  if (d.owners.length > 1) for (const o of d.owners) {
    const n = trucks.filter((v) => v.owner_id === o.id).length;
    if (n) fact("Чиї фури", o.name, n, "фур");
  }
  fact("Водії", "Водіїв усього", driverRows.length, "ос.");
  fact("Водії", "Водіїв без фури", driverRows.filter((r) => !r.v.truck).length, "ос.");
  for (const t of totals) {
    const s = totals.length > 1 ? `Гроші за місяць · ${t.dir.name}` : "Гроші за місяць";
    fact(s, "Закрито км", t.km, "км");
    fact(s, "Дохід", t.rev, t.cur);
    fact(s, "Витрати", t.spent, t.cur);
    fact(s, "Прибуток", r2(t.rev - t.spent), t.cur);
  }
  for (const c of new Set(debts.map((g) => g.currency))) fact("Борги", "Винні постачальникам", r2(debts.filter((g) => g.currency === c).reduce((s, g) => s + g.total, 0)), sign(c));
  const states = live.map((x) => expiryState(x.expires_on, d.today));
  fact("Документи", "Прострочених", states.filter((s) => s === "expired").length, "шт");
  fact("Документи", "Закінчуються за 14 днів", states.filter((s) => s === "week" || s === "soon").length, "шт");

  const driverIds = new Set(d.drivers.map((x) => x.id));
  return [
    { id: "trucks", cols: truckCols, rows: trucks.map((v) => ({ id: v.id, v: truckInfo(v) })) },
    { id: "money", month: true, cols: [...moneyCols, ...truckCols], rows: moneyRows },
    {
      id: "summary", month: true, rows: summary,
      cols: [
        { key: "section", label: "Розділ", group: "Зведення", width: 26, pick: true },
        { key: "name", label: "Показник", group: "Зведення", width: 34 },
        { key: "value", label: "Значення", group: "Зведення", type: "num", width: 16 },
        { key: "unit", label: "Одиниця", group: "Зведення", width: 10 },
      ],
    },
    {
      id: "trailers", rows: trailerRows,
      cols: [
        { key: "trailer", label: "Причіп", group: "Причіп", width: 22 },
        { key: "plate", label: "Номер", group: "Причіп", width: 13 },
        { key: "make", label: "Марка", group: "Причіп", width: 18, pick: true },
        { key: "year", label: "Рік", group: "Причіп", type: "num", width: 7 },
        { key: "axles", label: "Осей", group: "Причіп", type: "num", width: 7 },
        { key: "coupling", label: "Зчіпка", group: "Причіп" },
        { key: "vin", label: "VIN", group: "Причіп", width: 22 },
        { key: "color", label: "Колір", group: "Причіп" },
        { key: "status", label: "Статус", group: "Причіп", pick: true },
        { key: "direction", label: "Напрямок", group: "Причіп", pick: true },
        { key: "problems", label: "Відкритих проблем", group: "Причіп", type: "num", sum: true },
        { key: "notes", label: "Нотатки", group: "Причіп", width: 30 },
        { key: "truck", label: "На фурі", group: "Фура і власник", width: 22 },
        { key: "drivers", label: "Водії", group: "Фура і власник", width: 32 },
        { key: "owner", label: "Власник", group: "Фура і власник", width: 20, pick: true },
        ...docCols(new Set(trailers.map((v) => v.id))),
      ],
    },
    {
      id: "drivers", month: true, rows: driverRows,
      cols: [
        { key: "driver", label: "Водій", group: "Водій", width: 28 },
        { key: "phone", label: "Телефон", group: "Водій", width: 17 },
        { key: "status", label: "Статус", group: "Водій", pick: true },
        { key: "direction", label: "Напрямок", group: "Водій", pick: true },
        { key: "notes", label: "Нотатки", group: "Водій", width: 30 },
        { key: "truck", label: "Фура", group: "Фура", width: 24 },
        { key: "trailer", label: "Причіп", group: "Фура", width: 20 },
        { key: "owner", label: "Власник фури", group: "Фура", width: 20, pick: true },
        { key: "pay_km", label: "Км за місяць", group: "Зарплата за місяць", type: "num", sum: true },
        { key: "pay_rate", label: "Ставка за км", group: "Зарплата за місяць", type: "num" },
        { key: "pay_sum", label: "За кілометри", group: "Зарплата за місяць", type: "money", sum: true },
        { key: "pay_left", label: "До виплати", group: "Зарплата за місяць", type: "money", sum: true },
        ...docCols(driverIds),
      ],
    },
    {
      id: "documents",
      rows: live
        .filter((x) => (x.vehicle_id ? visible(d.vehicleById.get(x.vehicle_id)?.direction_id ?? null) : true))
        .map((x) => {
          const v = x.vehicle_id ? d.vehicleById.get(x.vehicle_id) : undefined;
          return {
            id: x.id,
            v: {
              whose: v ? vehicleName(v) : d.driverById.get(x.driver_id ?? "")?.full_name ?? null, kind: v ? (v.kind === "truck" ? "Фура" : "Причіп") : "Водій", type: x.doc_type, number: x.number, issued: x.issued_on, until: x.expires_on,
              left: daysLeftLabel(x.expires_on, d.today), days: x.expires_on ? daysBetween(d.today, x.expires_on) : null, owner: ownerName(v?.owner_id), notes: x.notes,
            },
          };
        }),
      cols: [
        { key: "whose", label: "Чий", group: "Документ", width: 26 },
        { key: "kind", label: "Фура, причіп чи водій", group: "Документ", width: 20, pick: true },
        { key: "type", label: "Документ", group: "Документ", width: 28, pick: true },
        { key: "number", label: "Номер", group: "Документ", width: 16 },
        { key: "issued", label: "Виданий", group: "Документ", type: "date", width: 12 },
        { key: "until", label: "Діє до", group: "Документ", type: "date", width: 12 },
        { key: "left", label: "Залишилось", group: "Документ", width: 20 },
        { key: "days", label: "Днів лишилось", group: "Документ", type: "num" },
        { key: "owner", label: "Власник", group: "Документ", width: 20, pick: true },
        { key: "notes", label: "Нотатки", group: "Документ", width: 30 },
      ],
    },
    {
      id: "expenses", month: true, rows: expenseRows,
      cols: [
        { key: "date", label: "Дата", group: "Витрата", type: "date", width: 12 },
        { key: "unit", label: "Машина", group: "Витрата", width: 24, pick: true },
        { key: "category", label: "Категорія", group: "Витрата", width: 18, pick: true },
        { key: "what", label: "Опис", group: "Витрата", width: 38 },
        { key: "supplier", label: "Постачальник", group: "Витрата", width: 22, pick: true },
        { key: "wallet", label: "Звідки платили", group: "Витрата", width: 18, pick: true },
        { key: "paper", label: "Чек чи накладна", group: "Витрата", width: 16, pick: true },
        { key: "paid", label: "Оплата", group: "Витрата", width: 12, pick: true },
        { key: "owner", label: "Власник машини", group: "Витрата", width: 20, pick: true },
        { key: "direction", label: "Напрямок", group: "Витрата", pick: true },
        { key: "cur", label: "Валюта", group: "Витрата", width: 8 },
        { key: "amount", label: "Сума", group: "Витрата", type: "money", sum: true, width: 15 },
      ],
    },
    {
      id: "debts", rows: debts.map((g) => ({ id: `${g.supplier}.${g.currency}`, cur: sign(g.currency), v: { supplier: g.supplier, count: g.items.length, oldest: g.oldest, cur: sign(g.currency), amount: g.total } })),
      cols: [
        { key: "supplier", label: "Постачальник", group: "Борг", width: 28 },
        { key: "count", label: "Рахунків", group: "Борг", type: "num", sum: true, width: 10 },
        { key: "oldest", label: "Найстаріший", group: "Борг", type: "date", width: 13 },
        { key: "cur", label: "Валюта", group: "Борг", width: 8 },
        { key: "amount", label: "Сума", group: "Борг", type: "money", sum: true, width: 15 },
      ],
    },
  ];
}

/** Заготовки без власника, якщо власників у кабінеті не більше одного. */
export function presetsFor(d: AppData) {
  return d.owners.length > 1 ? PRESETS : PRESETS.filter((p) => p.preset !== "owners").map((p) => ({ ...p, cols: p.cols.filter((c) => c !== "owner") }));
}

/** Своя таблиця з конструктора: той самий вигляд іде в Excel і на друк. */
export function buildTable(d: AppData, q: URLSearchParams) {
  const month = monthParam(q.get("month"), d.today);
  const cfg = configFromQuery(q, presetsFor(d));
  const set = tableSets(d, month).find((s) => s.id === cfg.set)!;
  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
  const report: Report = { title: set.month ? `${cfg.title}: ${label}` : cfg.title, file: `kriltrans-${cfg.preset}-${set.month ? month : d.today}`, sheets: [toSheet(set, cfg)], ...(signers(cfg.sign).length ? { sign: signers(cfg.sign) } : {}) };
  return { report, name: cfg.title, query: configToQuery(cfg), month: set.month ? month : null, count: applyTable(set, cfg).count };
}
