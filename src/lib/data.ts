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
  // Адмін нашої фірми бачить машини, водіїв і документи всіх, але гроші, склад і пошту — лише нашої фірми,
  // щоб підсумки не змішувались. Гроші партнера — у його кабінеті. Решті сховище й так віддає лише своє.
  const ours = <T,>(rows: T[]) => (me.role === "admin" && me.main ? rows.filter((r) => orgOf(r) === me.org) : rows);
  const money = <T extends "expenses" | "km_rates" | "income" | "acts" | "act_lines" | "inbox" | "driver_ledger" | "payslips" | "month_closes" | "km_reports" | "parts" | "trips">(t: T) => store.all(t).then(ours);
  const [directions, allVehicles, drivers, documents, expenses, kmRates, income, events, handovers, changeLog, acts, actLines, inbox, ledger, payslips, monthCloses, tires, tireEvents, trips, problems, kmReports, parts, tireRequests, payTemplates, owners] =
    await Promise.all([
      store.all("directions"),
      store.all("vehicles"),
      store.all("drivers"),
      store.all("documents"),
      money("expenses"),
      money("km_rates"),
      money("income"),
      store.all("calendar_events"),
      store.all("handovers"),
      store.all("change_log"),
      money("acts"),
      money("act_lines"),
      money("inbox"),
      money("driver_ledger"),
      money("payslips"),
      money("month_closes"),
      // Шини на машинах — усі, на складі — лише свої.
      store.all("tires").then((rows) => rows.filter((t) => t.vehicle_id || ours([t]).length)),
      store.all("tire_events"),
      money("trips"),
      store.all("problems"),
      money("km_reports"),
      money("parts"),
      store.all("tire_requests").then(ours),
      // Таблиця з'являється після оновлення бази 0010; до того — стандартні шаблони.
      store.all("pay_templates").then(ours).catch(() => null),
      store.all("owners").catch(() => null),
    ]);
  allVehicles.sort((a, b) => a.plate.localeCompare(b.plate));
  const vehicles = allVehicles.filter((v) => v.kind === "truck");
  const trailers = allVehicles.filter((v) => v.kind === "trailer");
  drivers.sort((a, b) => a.full_name.localeCompare(b.full_name, "uk"));
  return {
    user,
    /** Хто дивиться: кабінет, чи це адмін нашої фірми, чи головний. */
    me,
    /** Власники фур (порожньо, поки базу не оновили). Партнер бачить лише себе. */
    owners: (owners ?? []).filter((o) => me.org === "main" || o.id === me.org).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "uk")),
    ownersReady: Boolean(owners),
    /** Водії цього кабінету: для зарплати. */
    ourDrivers: ours(drivers),
    /** Машини цього кабінету: для грошових підсумків. */
    ourVehicles: ours(allVehicles),
    mode: store.mode,
    today: todayKyiv(),
    direction: await getDirection(),
    directions,
    /** Лише фури (БДФ). */
    vehicles,
    trailers,
    allVehicles,
    drivers,
    documents,
    expenses,
    kmRates,
    income,
    /** Акти від замовника, найновіші зверху. */
    acts: acts.sort((a, b) => ((a.period_to ?? a.received_at) < (b.period_to ?? b.received_at) ? 1 : -1)),
    actLines: actLines.sort((a, b) => a.n - b.n),
    /** Листи з пошти, найновіші зверху. */
    inbox: inbox.sort((a, b) => (a.received_at < b.received_at ? 1 : -1)),
    /** Події календаря; відхилені запити водіїв не показуються. */
    events: events.filter((e) => e.status !== "rejected" && (e.status !== "pending" || ours([e]).length > 0)),
    /** Усі події разом з відхиленими запитами (для кабінету водія). */
    allEvents: events,
    /** Рахунки водіїв, новіші зверху. */
    ledger: ledger.sort((a, b) => (a.on_date === b.on_date ? (a.created_at < b.created_at ? 1 : -1) : a.on_date < b.on_date ? 1 : -1)),
    payslips,
    /** Проблеми з машинами, новіші зверху. */
    problems: problems.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    tireRequests: tireRequests.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    /** Шаблони зарплати (з бази або стандартні три). */
    payTemplates: withDefaults(payTemplates, me.org),
    /** Чи є таблиця шаблонів у базі (інакше редагувати ще не можна). */
    payTemplatesSaved: Boolean(payTemplates?.length),
    parts: parts.sort((a, b) => a.name.localeCompare(b.name)),
    kmReports: kmReports.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
    tires,
    trips: trips.sort((a, b) => ((a.load_date ?? "") < (b.load_date ?? "") ? 1 : -1)),
    tireEvents: tireEvents.sort((a, b) => (a.date === b.date ? (a.created_at < b.created_at ? 1 : -1) : a.date < b.date ? 1 : -1)),
    closedMonths: monthCloses.map((m) => m.month).sort(),
    monthCloses,
    handovers: handovers.filter((h) => h.status !== "pending" || ours([h]).length > 0).sort((a, b) => (a.handed_on < b.handed_on ? 1 : -1)),
    changeLog: changeLog.sort((a, b) => (a.at < b.at ? 1 : -1)),
    /** Будь-яка одиниця: фура або причіп. */
    vehicleById: new Map(allVehicles.map((v) => [v.id, v])),
    /** Фура, до якої зараз прикріплено причіп. */
    truckByTrailer: new Map(vehicles.filter((v) => v.trailer_id).map((v) => [v.trailer_id!, v])),
    driverById: new Map(drivers.map((d) => [d.id, d])),
    directionById: new Map(directions.map((d) => [d.id, d])),
  };
});

export type AppData = Awaited<ReturnType<typeof loadAll>>;
