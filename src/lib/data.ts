import "server-only";
import { cache } from "react";
import { todayKyiv } from "./domain";
import { withDefaults } from "./payroll";
import { getDirection, getRole, requireUser } from "./session";
import { getStore, orgOf } from "./store";

/**
 * Усі дані для сторінки одним викликом. Автопарк маленький, тому так
 * простіше й швидше, ніж окремі запити під кожен екран.
 */
export const loadAll = cache(async () => {
  const user = await requireUser();
  const store = await getStore();
  const me = await getRole();
  // Сховище вже віддає лише те, що людина має бачити: свій кабінет і партнерів, чиї фури ведемо.
  const [directions, allVehicles, allDrivers, documents, everyExpense, allRates, allIncome, events, handovers, changeLog, everyAct, everyActLine, inbox, allLedger, allPayslips, monthCloses, tires, tireEvents, allTrips, problems, allKmReports, parts, tireRequests, payTemplates, owners] =
    await Promise.all([
      store.all("directions"),
      store.all("vehicles"),
      store.all("drivers"),
      store.all("documents"),
      store.all("expenses"),
      store.all("km_rates"),
      store.all("income"),
      store.all("calendar_events"),
      store.all("handovers"),
      store.all("change_log"),
      store.all("acts"),
      store.all("act_lines"),
      store.all("inbox"),
      store.all("driver_ledger"),
      store.all("payslips"),
      store.all("month_closes"),
      store.all("tires"),
      store.all("tire_events"),
      store.all("trips"),
      store.all("problems"),
      store.all("km_reports"),
      store.all("parts"),
      store.all("tire_requests"),
      // Таблиця з'являється після оновлення бази 0010; до того — стандартні шаблони.
      store.all("pay_templates").catch(() => null),
      store.all("owners").catch(() => null),
    ]);
  // Фури партнера видно, а його гроші й зарплата входять у наші лише з відповідною галочкою.
  const only = <T,>(orgs: string[] | null, rows: T[]) => (orgs ? rows.filter((r) => orgs.includes(orgOf(r))) : rows);
  const money = me.role === "admin" ? me.money : null;
  const pay = me.role === "admin" ? me.pay : null;
  const [expenses, kmRates, income, acts, actLines, trips] = [only(money, everyExpense), only(money, allRates), only(money, allIncome), only(money, everyAct), only(money, everyActLine), only(money, allTrips)];
  const [ledger, payslips, kmReports] = [only(pay, allLedger), only(pay, allPayslips), only(pay, allKmReports)];
  allDrivers.sort((a, b) => a.full_name.localeCompare(b.full_name, "uk"));
  // Наш водій на фурі партнера має там другу картку: у списках показуємо людину один раз.
  const drivers = allDrivers.filter((x) => !x.linked_driver_id || !allDrivers.some((y) => y.id === x.linked_driver_id));
  const ownTemplates = withDefaults(payTemplates?.filter((t) => orgOf(t) === me.org), me.org);
  allVehicles.sort((a, b) => a.plate.localeCompare(b.plate));
  const vehicles = allVehicles.filter((v) => v.kind === "truck");
  const trailers = allVehicles.filter((v) => v.kind === "trailer");
  return {
    user,
    /** Хто дивиться: кабінет, чи це адмін нашої фірми, чи головний. */
    me,
    /** Власники фур (порожньо, поки базу не оновили). Партнер бачить лише себе. */
    owners: (owners ?? []).filter((o) => me.org === "main" || o.id === me.org).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "uk")),
    ownersReady: Boolean(owners),
    mode: store.mode,
    today: todayKyiv(),
    direction: await getDirection(),
    directions,
    /** Лише фури (БДФ). */
    vehicles,
    trailers,
    allVehicles,
    drivers,
    /** Разом з другими картками наших водіїв у кабінетах партнерів. */
    allDrivers,
    documents,
    expenses,
    /** Витрати всіх видимих фур, навіть тих, чиї гроші в наші підсумки не входять: для історії ремонтів. */
    everyExpense,
    /** Дані для розрахунку зарплати. */
    payData: { ledger, acts: everyAct, actLines: everyActLine, allVehicles, handovers, kmReports, payTemplates: [...ownTemplates, ...withDefaults(payTemplates?.filter((t) => orgOf(t) !== me.org), "")] },
    kmRates,
    income,
    /** Акти від замовника, найновіші зверху. */
    acts: acts.sort((a, b) => ((a.period_to ?? a.received_at) < (b.period_to ?? b.received_at) ? 1 : -1)),
    actLines: actLines.sort((a, b) => a.n - b.n),
    /** Листи з пошти, найновіші зверху. */
    inbox: inbox.sort((a, b) => (a.received_at < b.received_at ? 1 : -1)),
    /** Події календаря; відхилені запити водіїв не показуються. */
    events: events.filter((e) => e.status !== "rejected"),
    /** Усі події разом з відхиленими запитами (для кабінету водія). */
    allEvents: events,
    /** Рахунки водіїв, новіші зверху. */
    ledger: ledger.sort((a, b) => (a.on_date === b.on_date ? (a.created_at < b.created_at ? 1 : -1) : a.on_date < b.on_date ? 1 : -1)),
    payslips,
    /** Проблеми з машинами, новіші зверху. */
    problems: problems.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    tireRequests: tireRequests.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    /** Шаблони зарплати (з бази або стандартні три). */
    payTemplates: [...ownTemplates, ...withDefaults(payTemplates?.filter((t) => orgOf(t) !== me.org), "")],
    /** Лише свого кабінету: їх можна змінювати. */
    ownTemplates,
    /** Чи є таблиця шаблонів у базі (інакше редагувати ще не можна). */
    payTemplatesSaved: Boolean(payTemplates?.some((t) => orgOf(t) === me.org)),
    parts: parts.sort((a, b) => a.name.localeCompare(b.name)),
    kmReports: kmReports.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    tires,
    trips: trips.sort((a, b) => ((a.load_date ?? "") < (b.load_date ?? "") ? 1 : -1)),
    tireEvents: tireEvents.sort((a, b) => (a.date === b.date ? (a.created_at < b.created_at ? 1 : -1) : a.date < b.date ? 1 : -1)),
    closedMonths: monthCloses.map((m) => m.month).sort(),
    monthCloses,
    handovers: handovers.sort((a, b) => (a.handed_on < b.handed_on ? 1 : -1)),
    changeLog: changeLog.sort((a, b) => (a.at < b.at ? 1 : -1)),
    /** Будь-яка одиниця: фура або причіп. */
    vehicleById: new Map(allVehicles.map((v) => [v.id, v])),
    /** Фура, до якої зараз прикріплено причіп. */
    truckByTrailer: new Map(vehicles.filter((v) => v.trailer_id).map((v) => [v.trailer_id!, v])),
    driverById: new Map(allDrivers.map((d) => [d.id, d])),
    directionById: new Map(directions.map((d) => [d.id, d])),
  };
});

export type AppData = Awaited<ReturnType<typeof loadAll>>;
