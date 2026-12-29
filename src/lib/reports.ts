import { debtsBySupplier, hasDocument } from "./alerts";
import { daysLeftLabel, expenseTotal, formatDate, inMonth, revenueFor, vehicleName } from "./domain";
import { DRIVER_STATUS, EXPENSE_CATEGORY, VEHICLE_STATUS } from "./labels";
import type { AppData } from "./data";
import type { Expense } from "./types";

export type CellValue = string | number | null;
export interface ReportSheet {
  name: string;
  columns: { header: string; width?: number; money?: boolean; /** Число без розділювача тисяч (рік). */ plain?: boolean }[];
  rows: CellValue[][];
  /** Номери рядків, які виділяємо: заголовки груп і підсумки. */
  strong?: number[];
  /** Підсумковий рядок. */
  total?: CellValue[];
}
export interface Report {
  title: string;
  file: string;
  /** Хто підписує внизу: «Склав», «Перевірив». */
  sign?: string[];
  sheets: ReportSheet[];
}

export const REPORTS = {
  money: "Гроші за місяць",
  documents: "Документи",
  fleet: "Автопарк",
} as const;
export type ReportId = keyof typeof REPORTS;

// Пальне закриває Нова пошта, тому окремо рахуємо шини.
const isTires = (e: Expense) => e.category === "tires";
const isRepair = (e: Expense) => e.category === "repair" || e.category === "parts" || e.category === "tires";
const r2 = (n: number) => Math.round(n * 100) / 100;

const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });

/** Будує звіт з даних. Один і той самий звіт іде в Excel і на друк (PDF). */
export function buildReport(id: ReportId, d: AppData, params: { month?: string }): Report {
  const visible = (dir: string | null) => d.direction === "all" || dir === null || dir === d.direction;

  if (id === "money") {
    const month = params.month && /^\d{4}-\d{2}$/.test(params.month) ? params.month : d.today.slice(0, 7);
    const dirs = d.directions.filter((x) => visible(x.id));
    const vName = (id: string | null) => (id ? vehicleName(d.vehicleById.get(id)) : "загальні");
    const cur = (c: string) => (c === "UAH" ? "₴" : c === "EUR" ? "€" : c);

    // Окремий аркуш на кожен напрямок, бо гривні й євро не складаються.
    const perTruck: ReportSheet[] = dirs.map((dir) => {
      const expenses = d.expenses.filter((e) => e.direction_id === dir.id && inMonth(e.spent_on, month));
      const income = d.income.filter((x) => x.direction_id === dir.id && inMonth(x.period_to, month));
      const trucks = d.allVehicles.filter((v) => v.kind === "truck").filter((v) => v.direction_id === dir.id || expenses.some((e) => e.vehicle_id === v.id));
      const rows: CellValue[][] = trucks.map((v) => {
        const vi = income.filter((x) => x.vehicle_id === v.id);
        const ve = expenses.filter((e) => e.vehicle_id === v.id || (e.vehicle_id && e.vehicle_id === v.trailer_id));
        const rev = revenueFor(vi, d.kmRates);
        const tires = expenseTotal(ve.filter(isTires));
        const rep = expenseTotal(ve.filter(isRepair));
        const oth = expenseTotal(ve.filter((e) => !isTires(e) && !isRepair(e)));
        return [vehicleName(v), r2(vi.reduce((s, x) => s + x.km, 0)), rev, tires, rep, oth, r2(rev - tires - rep - oth)];
      });
      const assigned = new Set(trucks.flatMap((v) => [v.id, v.trailer_id].filter(Boolean)));
      const general = expenseTotal(expenses.filter((e) => !e.vehicle_id || !assigned.has(e.vehicle_id)));
      if (general) rows.push(["Загальні витрати", null, null, null, null, general, -general]);
      const sum = (i: number) => r2(rows.reduce((s, r) => s + (Number(r[i]) || 0), 0));
      const c = cur(dir.currency);
      return {
        name: dirs.length > 1 ? `По фурах · ${dir.name}` : "По фурах",
        columns: [
          { header: "Фура", width: 24 },
          { header: "Закрито км", width: 12 },
          { header: `Дохід, ${c}`, width: 14, money: true },
          { header: `Шини, ${c}`, width: 14, money: true },
          { header: `Ремонт і запчастини, ${c}`, width: 20, money: true },
          { header: `Інше, ${c}`, width: 14, money: true },
          { header: `Прибуток, ${c}`, width: 14, money: true },
        ],
        rows,
        total: ["Разом", sum(1), sum(2), sum(3), sum(4), sum(5), sum(6)],
      };
    });

    const expenses = d.expenses.filter((e) => visible(e.direction_id) && inMonth(e.spent_on, month));
    const currencies = new Set(expenses.map((e) => e.currency));
    return {
      title: `${REPORTS.money}: ${monthLabel(month)}`,
      file: `kriltrans-groshi-${month}`,
      sheets: [
        ...perTruck,
        {
          name: "Витрати",
          columns: [
            { header: "Дата", width: 11 },
            { header: "Машина", width: 22 },
            { header: "Категорія", width: 16 },
            { header: "Опис", width: 36 },
            { header: "Постачальник", width: 20 },
            { header: "Звідки платили", width: 18 },
            { header: "Документ", width: 13 },
            { header: "Оплата", width: 10 },
            { header: "Валюта", width: 7 },
            { header: "Сума", width: 14, money: true },
          ],
          rows: [...expenses]
            .sort((a, b) => a.spent_on.localeCompare(b.spent_on))
            .map((e) => [
              formatDate(e.spent_on),
              vName(e.vehicle_id),
              EXPENSE_CATEGORY[e.category],
              e.description,
              e.supplier ?? null,
              e.wallet ?? null,
              hasDocument(e) ? "є" : "без документа",
              e.unpaid ? "в борг" : "оплачено",
              cur(e.currency),
              Number(e.amount),
            ]),
          total: currencies.size === 1 ? ["Разом", null, null, null, null, null, null, null, cur([...currencies][0]), expenseTotal(expenses)] : undefined,
        },
        {
          name: "Борги",
          columns: [
            { header: "Постачальник", width: 28 },
            { header: "Рахунків", width: 10 },
            { header: "Найстаріший", width: 12 },
            { header: "Валюта", width: 7 },
            { header: "Сума", width: 14, money: true },
          ],
          rows: debtsBySupplier(d.expenses.filter((e) => visible(e.direction_id))).map((g) => [g.supplier, g.items.length, formatDate(g.oldest), cur(g.currency), g.total]),
        },
      ],
    };
  }

  if (id === "documents") {
    const docs = d.documents.filter((x) => !x.archived_at).sort((a, b) => (a.expires_on ?? "9999").localeCompare(b.expires_on ?? "9999"));
    return {
      title: `${REPORTS.documents} на ${formatDate(d.today)}`,
      file: `kriltrans-dokumenty-${d.today}`,
      sheets: [
        {
          name: "Документи",
          columns: [
            { header: "Чий", width: 24 },
            { header: "Документ", width: 26 },
            { header: "Номер", width: 16 },
            { header: "Виданий", width: 11 },
            { header: "Діє до", width: 11 },
            { header: "Залишилось", width: 18 },
          ],
          rows: docs.map((doc) => [
            doc.vehicle_id ? vehicleName(d.vehicleById.get(doc.vehicle_id)) : d.driverById.get(doc.driver_id!)?.full_name ?? "?",
            doc.doc_type,
            doc.number,
            formatDate(doc.issued_on),
            formatDate(doc.expires_on),
            daysLeftLabel(doc.expires_on, d.today),
          ]),
        },
      ],
    };
  }

  // fleet
  return {
    title: `${REPORTS.fleet} на ${formatDate(d.today)}`,
    file: `kriltrans-avtopark-${d.today}`,
    sheets: [
      {
        name: "Фури",
        columns: [
          { header: "Фура", width: 22 },
          { header: "Марка", width: 18 },
          { header: "Рік", width: 6 },
          { header: "Статус", width: 12 },
          { header: "Водії", width: 32 },
          { header: "Причіп", width: 18 },
          { header: "Пробіг, км", width: 12 },
          { header: "ТО на, км", width: 12 },
          ...(d.owners.length > 1 ? [{ header: "Власник", width: 20 }] : []),
        ],
        rows: d.vehicles.filter((v) => visible(v.direction_id)).map((v) => [
          vehicleName(v),
          [v.make, v.model].filter(Boolean).join(" "),
          v.year,
          VEHICLE_STATUS[v.status].label,
          [v.current_driver_id, v.second_driver_id].filter(Boolean).map((x) => d.driverById.get(x!)?.full_name).join(", "),
          v.trailer_id ? vehicleName(d.vehicleById.get(v.trailer_id)) : null,
          v.odometer_km,
          v.next_service_km,
          ...(d.owners.length > 1 ? [d.owners.find((o) => o.id === v.owner_id)?.name ?? null] : []),
        ]),
      },
      {
        name: "Причепи",
        columns: [
          { header: "Причіп", width: 22 },
          { header: "Марка", width: 18 },
          { header: "Рік", width: 6 },
          { header: "Осей", width: 6 },
          { header: "На фурі", width: 22 },
          ...(d.owners.length > 1 ? [{ header: "Власник", width: 20 }] : []),
        ],
        rows: d.trailers.filter((v) => visible(v.direction_id)).map((t) => [
          vehicleName(t),
          [t.make, t.model].filter(Boolean).join(" "),
          t.year,
          t.axles,
          d.truckByTrailer.get(t.id) ? vehicleName(d.truckByTrailer.get(t.id)) : "вільний",
          ...(d.owners.length > 1 ? [d.owners.find((o) => o.id === t.owner_id)?.name ?? null] : []),
        ]),
      },
      {
        name: "Водії",
        columns: [
          { header: "Водій", width: 28 },
          { header: "Телефон", width: 16 },
          { header: "Статус", width: 14 },
        ],
        rows: d.drivers.map((x) => [x.full_name, x.phone, DRIVER_STATUS[x.status].label]),
      },
    ],
  };
}
