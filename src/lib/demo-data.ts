import { addDays, todayKyiv } from "./domain";
import { actKm, parseAct } from "./act";
import { wheelPositions } from "./tires";
import { ACT_ROWS } from "./__fixtures__/act-sample";
import type { AppAdmin, Owner, PartnerUser,
  TgLink,
  TgNotice,
  TgSession,
  TireRequest,
  Act,
  ActLineRow,
  InboxMail,
  CalendarEvent,
  ChangeLog,
  Direction,
  DocumentRecord,
  Driver,
  Expense,
  Handover,
  Income,
  KmRate,
  KmReport,
  Part,
  LedgerEntry,
  MonthClose,
  Payslip,
  Tire,
  TireEvent,
  Trip,
  Vehicle,
  VehicleStatus,
  VehicleProblem,
} from "./types";

/**
 * Демо-дані: показуються, поки не підключено Supabase.
 * Номери, імена й суми вигадані.
 */
export function buildDemoData() {
  const today = todayKyiv();
  const monthStart = `${today.slice(0, 7)}-01`;

  const directions: Direction[] = [
    { id: "np", name: "Нова пошта", currency: "UAH", color: "#dc2626" },
    { id: "eu", name: "Європа", currency: "EUR", color: "#2563eb" },
  ];

  const names = [
    "Петренко Олег", "Коваль Іван", "Шевчук Андрій", "Бондар Сергій", "Ткаченко Микола",
    "Мельник Василь", "Кравчук Роман", "Олійник Юрій", "Лисенко Віктор", "Савчук Тарас",
    "Гнатюк Богдан", "Романюк Петро", "Марчук Ігор", "Дмитрук Степан", "Захарчук Олександр",
    "Поліщук Максим", "Кушнір Денис", "Яковенко Артем", "Сидоренко Павло", "Литвин Євген",
  ];
  const driverStatuses: Driver["status"][] = ["working", "working", "working", "rest", "working", "vacation"];
  const drivers: Driver[] = names.map((full_name, i) => ({
    id: `d${i + 1}`,
    full_name,
    phone: `+380 67 ${String(210 + i * 13).padStart(3, "0")} ${String(10 + i).padStart(2, "0")} ${30 + i}`,
    telegram_chat_id: null,
    direction_id: i === 14 || i === 15 ? "eu" : "np",
    status: i >= 16 ? "working" : driverStatuses[i % driverStatuses.length],
    pay_note: i % 2 ? "2,2 грн за закритий км" : "2,5 грн за км + добові",
    notes: null,
    // Шаблони зарплати: більшість з бронюванням від НП, частина — не від НП чи своє; одному — своя ставка.
    km_rate: i === 5 ? 6.8 : null,
    pay_template_id: i === 14 || i === 15 ? "own" : (["np", "np", "other", "own", "np"] as const)[i % 5],
    email: null,
  }));

  const codes = ["3031", "4417", "5520", "1208", "7733", "2690", "8812", "3305", "6147", "9021", "1576", "4888", "7402", "5639", "0915", "2274"];
  const aliases = ["Біла", null, "Стара", null, "Синя", null, null, "Нова", null, null, "Червона", null, null, null, "Європейка", null];
  const makes: [string, string, number][] = [["DAF", "XF", 480], ["MAN", "TGX 18.470", 470], ["Volvo", "FH", 460], ["Renault", "T", 480], ["Scania", "R", 450], ["DAF", "XF", 440]];
  const colors = ["Білий", "Сріблястий", "Синій", "Білий", "Червоний", "Білий"];
  const statusCycle: VehicleStatus[] = ["on_trip", "on_trip", "rest", "on_trip", "waiting", "on_trip", "repair", "on_trip"];
  // Другий водій на деяких фурах (екіпаж із двох).
  const second: Record<number, string> = { 0: "d17", 2: "d18", 7: "d19", 14: "d20" };

  const trucks: Vehicle[] = codes.map((code, i) => {
    const [make, model, hp] = makes[i % makes.length];
    const odometer = 380_000 + i * 23_517;
    return {
      id: `v${i + 1}`,
      plate: `${i % 3 === 0 ? "BC" : "AA"} ${code} ${["HI", "KX", "TP", "EM"][i % 4]}`,
      alias: aliases[i],
      kind: "truck",
      make,
      model,
      year: 2016 + (i % 7),
      vin: `XLRTE47MS0E${String(612000 + i * 37)}`,
      color: colors[i % colors.length],
      direction_id: i >= 14 ? "eu" : "np",
      status: i === 13 ? "inactive" : statusCycle[i % statusCycle.length],
      photo_path: null,
      notes: null,
      power_hp: hp,
      adblue: i % 5 !== 3,
      tank1_l: [430, 400, 600, 430][i % 4],
      tank2_l: i % 3 === 0 ? 400 : null,
      current_driver_id: i === 4 || i === 13 ? null : `d${i + 1}`,
      second_driver_id: second[i] ?? null,
      trailer_id: i === 13 ? null : `t${i + 1}`,
      odometer_km: odometer,
      next_service_km: odometer + [300, 12_400, 960, 14_100, 1_320, 9_800, 600, 15_500, 1_680, 7_300, 11_200, 500][i % 12],
      gps_source: i === 9 ? "wialon" : "freetrack",
      axles: null,
      coupling: null,
    };
  });

  const trailerMakes: [string, string][] = [["Krone", "BDF Tandem"], ["Schmitz Cargobull", "ZWF 18"], ["Kögel", "BDF Tandem"]];
  const trailers: Vehicle[] = codes.map((_, i) => {
    const [make, model] = trailerMakes[i % trailerMakes.length];
    return {
      id: `t${i + 1}`,
      plate: `${i % 2 ? "AA" : "BC"} ${String(1100 + i * 271).slice(0, 4)} X${["T", "K", "M"][i % 3]}`,
      alias: `П-${String(i + 1).padStart(2, "0")}`,
      kind: "trailer",
      make,
      model,
      year: 2014 + (i % 8),
      vin: `WKESD000000${String(781000 + i * 53)}`,
      color: "Сірий",
      direction_id: i >= 14 ? "eu" : "np",
      status: i === 13 ? "waiting" : "on_trip",
      photo_path: null,
      notes: null,
      power_hp: null,
      adblue: null,
      tank1_l: null,
      tank2_l: null,
      current_driver_id: null,
      second_driver_id: null,
      trailer_id: null,
      odometer_km: null,
      next_service_km: null,
      gps_source: null,
      axles: 2,
      coupling: i % 3 === 1 ? "turntable" : "drawbar",
    };
  });
  // Ще два вільні причепи без машини.
  trailers.push(
    { ...trailers[0], id: "t17", plate: "BC 9917 XT", alias: "П-17", status: "waiting", direction_id: "np" },
    { ...trailers[1], id: "t18", plate: "AA 9918 XK", alias: "П-18", status: "repair", direction_id: "np" },
  );
  const vehicles = [...trucks, ...trailers];
  for (const v of trailers) Object.assign(v, { owner_id: "nazar" });
  // Чиї фури: більшість Назара, частина батька, дві — партнера з окремим кабінетом.
  const owners: Owner[] = [
    { id: "nazar", name: "Назар", kind: "own", note: null, sort: 1 },
    { id: "marian", name: "Марян (батько)", kind: "own", note: null, sort: 2 },
    { id: "partner-demo", name: "Петро Коваленко", kind: "partner", note: "Свої дві фури, працює через нас", sort: 3 },
  ];
  trucks.forEach((t, i) => {
    const owner = i === 11 || i === 12 ? "partner-demo" : i >= 7 && i <= 10 ? "marian" : "nazar";
    const org = owner === "partner-demo" ? owner : "main";
    for (const v of [t, trailers.find((x) => x.id === t.trailer_id)]) if (v) Object.assign(v, { owner_id: owner, org_id: org, gps_ok: true });
    if (org !== "main") for (const x of drivers.filter((y) => y.id === t.current_driver_id || y.id === t.second_driver_id)) Object.assign(x, { org_id: org, pay_template_id: null, km_rate: 7 });
  });

  // Терміни документів розкидані так, щоб були і прострочені, і ті, що скоро закінчуються.
  const offsets = [120, 9, 200, 45, -3, 13, 300, 6, 80, 160, 30, 250];
  const documents: DocumentRecord[] = [];
  vehicles.forEach((v, i) => {
    const types = v.kind === "truck"
      ? ["ОСЦПВ (автоцивілка)", "Обов'язковий технічний контроль", "Калібрування тахографа"]
      : ["ОСЦПВ (автоцивілка)", "Обов'язковий технічний контроль"];
    types.forEach((t, j) => {
      const expires = addDays(today, offsets[(i * 5 + j * 7) % offsets.length] + (j === 1 ? 3 : 0) + (v.kind === "trailer" ? 40 : 0));
      documents.push({
        id: `doc-${v.id}-${j}`,
        owner_type: "vehicle",
        vehicle_id: v.id,
        driver_id: null,
        doc_type: t,
        number: `${["ЕР", "ТК", "ТХ"][j]}-${200000 + i * 131 + j}`,
        issued_on: addDays(expires, -365),
        expires_on: expires,
        file_path: null,
        notes: null,
        archived_at: null,
      });
    });
  });
  drivers.forEach((d, i) => {
    ["Посвідчення водія", "Медична довідка"].forEach((t, j) => {
      const expires = addDays(today, j === 0 ? 400 + i * 30 : offsets[(i + 5) % offsets.length] + 40);
      documents.push({
        id: `doc-${d.id}-${j}`,
        owner_type: "driver",
        vehicle_id: null,
        driver_id: d.id,
        doc_type: t,
        number: `${["ВХ", "МД"][j]}${100000 + i * 97}`,
        issued_on: addDays(expires, j === 0 ? -3650 : -365),
        expires_on: expires,
        file_path: null,
        notes: null,
        archived_at: null,
      });
    });
  });

  const expenses: Expense[] = [];
  trucks.forEach((v, i) => {
    if (v.status === "inactive") return;
    const currency = v.direction_id === "eu" ? "EUR" : "UAH";
    const k = currency === "EUR" ? 0.024 : 1;
    expenses.push(
      { id: `e${i}-1`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: v.current_driver_id, category: "other", amount: Math.round((700 + (i % 3) * 100) * k), currency, spent_on: addDays(monthStart, 2), description: "Мийка фури", deduct_from_driver: false },
      { id: `e${i}-2`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: v.current_driver_id, category: "parts", amount: Math.round((2_400 + i * 150) * k), currency, spent_on: addDays(monthStart, 8), description: "Фільтри й дрібні запчастини", deduct_from_driver: false },
    );
    if (i % 3 === 0)
      expenses.push({ id: `e${i}-3`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: null, category: "repair", amount: Math.round((12_000 + i * 2_000) * k), currency, spent_on: addDays(monthStart, 5), description: i === 0 ? "Ремонт коробки передач" : "Заміна гальмівних колодок", deduct_from_driver: false });
    if (i % 4 === 1)
      expenses.push({ id: `e${i}-5`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: null, category: "parts", amount: Math.round((4_800 + i * 300) * k), currency, spent_on: addDays(monthStart, 4), description: "Фільтри, олива", deduct_from_driver: false });
    if (i === 2)
      expenses.push({ id: `e${i}-4`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: v.current_driver_id, category: "fines", amount: 1_700, currency, spent_on: addDays(monthStart, 6), description: "Штраф за перевищення", deduct_from_driver: true });
  });
  expenses.push({ id: "e-ins", direction_id: "np", vehicle_id: null, driver_id: null, category: "insurance", amount: 18_400, currency: "UAH", spent_on: addDays(monthStart, 1), description: "Страхування вантажу (на всі машини)", deduct_from_driver: false });

  const kmRates: KmRate[] = [
    { id: "r1", direction_id: "np", vehicle_id: null, rate_per_km: 22, currency: "UAH", valid_from: "2026-01-01" },
    { id: "r3", direction_id: "np", vehicle_id: "v3", rate_per_km: 23, currency: "UAH", valid_from: "2026-10-01" },
    { id: "r2", direction_id: "eu", vehicle_id: null, rate_per_km: 1.15, currency: "EUR", valid_from: "2026-01-01" },
  ];

  // Дохід: за кожен закритий тиждень приходить акт від замовника (як лист НЕО-ТРАНС),
  // з нього дохід зараховується автоматично. Поточний тиждень — оцінка км × ставка.
  const income: Income[] = [];
  const acts: Act[] = [];
  const actLines: ActLineRow[] = [];
  const CITIES = ["Київ", "Рівне", "Львів", "Вінниця", "Чернігів", "Біла Церква", "Житомир", "Полтава", "Одеса", "Хмельницький"];
  const weekStarts: string[] = [];
  for (let d = monthStart; d <= today; d = addDays(d, 7)) weekStarts.push(d);
  trucks.forEach((v, i) => {
    if (v.status === "inactive") return;
    weekStarts.forEach((from, w) => {
      const closed = addDays(from, 6) <= today;
      const to = closed ? addDays(from, 6) : today;
      const km = 3_200 + ((i * 377 + w * 211) % 1_300);
      const rate = v.direction_id === "np" ? (v.id === "v3" ? 23 : 22) : 1.15;
      let actId: string | null = null;
      if (closed && v.direction_id === "np") {
        actId = `act-${v.id}-${w}`;
        const legs = 5 + (i % 3);
        let left = km;
        let city = CITIES[i % CITIES.length];
        for (let n = 1; n <= legs; n++) {
          const qty = n === legs ? left : Math.round((km / legs) * (0.7 + ((i + n * 7) % 6) / 10));
          left -= qty;
          const next = CITIES[(i + n * 3) % CITIES.length];
          const day = addDays(from, Math.min(6, Math.floor(((n - 1) * 7) / legs)));
          actLines.push({ id: `${actId}-${n}`, act_id: actId, n, route: `${city} - ${next}`, qty, price: rate, amount: Math.round(qty * rate * 100) / 100, kind: "km", date_from: day, date_to: day });
          city = next;
        }
        acts.push({
          id: actId, direction_id: v.direction_id, vehicle_id: v.id, plate: v.plate.replace(/\s/g, ""), car: `${v.make} ${v.model ?? ""}`.trim(),
          customer: "ТОВ \"НЕО-ТРАНС\"", contract: "573-НТ-П", period_from: from, period_to: to, km, total: Math.round(km * rate * 100) / 100,
          status: "ok", issues: [], source: "email", source_ref: `demo-${actId}`, email_subject: `Акт ${v.plate.replace(/\s/g, "")} ${from}–${to}`,
          file_name: `Акт_${v.plate.replace(/\s/g, "")}.xlsx`, file_path: null, received_at: `${addDays(to, 1)}T07:15:00Z`,
        });
      }
      income.push({
        id: `inc-${v.id}-${w}`,
        direction_id: v.direction_id,
        vehicle_id: v.id,
        period_from: from,
        period_to: to,
        km,
        // Закритий тиждень НП — сума з акту; поточний рахується за ставкою.
        amount: actId ? Math.round(km * rate * 100) / 100 : null,
        source: actId ? "act" : "manual",
        note: actId ? "договір 573-НТ-П · ТОВ \"НЕО-ТРАНС\"" : null,
        act_id: actId,
      });
    });
  });

  // Історія за попередні ~10 тижнів, щоб графіки «по тижнях» мали що показати.
  trucks.forEach((v, i) => {
    if (v.status === "inactive") return;
    const currency = v.direction_id === "eu" ? "EUR" : "UAH";
    const k = currency === "EUR" ? 0.024 : 1;
    const rate = v.direction_id === "np" ? 22 : 1.15;
    for (let w = 1; w <= 10; w++) {
      const from = addDays(monthStart, -7 * w);
      const km = 3_000 + ((i * 431 + w * 173) % 1_500);
      income.push({ id: `inc-h-${v.id}-${w}`, direction_id: v.direction_id, vehicle_id: v.id, period_from: from, period_to: addDays(from, 6), km, amount: Math.round(km * rate * 100) / 100, source: "manual", note: null, act_id: null } as Income);
      if ((i + w) % 2 === 0)
        expenses.push({ id: `e-h-${i}-${w}`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: null, category: (["parts", "repair", "other", "parts"] as const)[(i + w) % 4], amount: Math.round((1_500 + ((i * 977 + w * 613) % 9_000)) * k), currency, spent_on: addDays(from, (i + w) % 6), description: ["Фільтри й дрібні запчастини", "Ремонт ходової", "Мийка фури", "Олива, антифриз"][(i + w) % 4], deduct_from_driver: false });
    }
  });

  // Акт з листа, фури якого ще немає в автопарку: чекає на перевірку.
  const sample = parseAct(ACT_ROWS);
  acts.push({
    id: "act-sample", direction_id: null, vehicle_id: null, plate: sample.plate, car: sample.car, customer: sample.customer,
    contract: sample.contract, period_from: sample.period_from, period_to: sample.period_to, km: actKm(sample), total: sample.total,
    status: "review", issues: [`Фури ${sample.plate} немає в автопарку`], source: "email", source_ref: "demo-sample",
    email_subject: "Акт BC9731TP 01.12–05.12", file_name: "Акт_BC9731TP.xlsx", file_path: null, received_at: `${addDays(today, -7)}T07:20:00Z`,
  });
  sample.lines.forEach((l) => actLines.push({ id: `act-sample-${l.n}`, act_id: "act-sample", ...l }));

  const events: CalendarEvent[] = [
    { id: "c1", kind: "repair", title: "Ремонт коробки", vehicle_id: "v1", driver_id: null, starts_on: addDays(today, 3), ends_on: addDays(today, 4), original_starts_on: addDays(today, 0), done: false, notes: "Перенесли: водій був у рейсі" },
    { id: "c2", kind: "service", title: "ТО-2, заміна оливи", vehicle_id: "v1", driver_id: null, starts_on: addDays(today, 1), ends_on: null, original_starts_on: null, done: false, notes: null },
    { id: "c3", kind: "shift", title: "Зміна водіїв", vehicle_id: "v3", driver_id: "d3", starts_on: addDays(today, 2), ends_on: null, original_starts_on: null, done: false, notes: null },
    { id: "c4", kind: "vacation", title: "Відпустка", vehicle_id: null, driver_id: "d6", starts_on: addDays(today, -2), ends_on: addDays(today, 12), original_starts_on: null, done: false, notes: "Заміняє: Гнатюк Богдан" },
    { id: "c5", kind: "repair", title: "Заміна ресори", vehicle_id: "v7", driver_id: null, starts_on: addDays(today, 0), ends_on: addDays(today, 1), original_starts_on: null, done: false, notes: null },
    { id: "c6", kind: "service", title: "Калібрування тахографа", vehicle_id: "v9", driver_id: null, starts_on: addDays(today, 9), ends_on: null, original_starts_on: null, done: false, notes: null },
    { id: "c7", kind: "repair", title: "Ремонт тенту причепа", vehicle_id: "t18", driver_id: null, starts_on: addDays(today, 1), ends_on: addDays(today, 2), original_starts_on: null, done: false, notes: null },
    { id: "c9", kind: "repair", title: "Заміна зчеплення", vehicle_id: "v1", driver_id: null, starts_on: addDays(today, 3), ends_on: null, original_starts_on: null, done: false, notes: "Водій каже: пробуксовує на підйомі" },
    { id: "c10", kind: "repair", title: "Травить повітря в пневмосистемі", vehicle_id: "v1", driver_id: null, starts_on: addDays(today, 3), ends_on: null, original_starts_on: null, done: false, notes: "Шипить біля ресивера, тиск падає за ніч" },
    { id: "c11", kind: "repair", title: "Заміна лівої фари", vehicle_id: "v1", driver_id: null, starts_on: addDays(today, 3), ends_on: null, original_starts_on: null, done: false, notes: "Фара є на складі" },
    { id: "c12", kind: "vacation", title: "Відпустка", vehicle_id: null, driver_id: "d4", starts_on: addDays(today, 10), ends_on: addDays(today, 20), original_starts_on: null, done: false, notes: "Весілля брата", status: "pending" },
    { id: "c8", kind: "shift", title: "Зміна екіпажу", vehicle_id: "v15", driver_id: "d15", starts_on: addDays(today, 5), ends_on: null, original_starts_on: null, done: false, notes: null },
  ];

  const handovers: Handover[] = [
    {
      id: "h1", vehicle_id: "v1", trailer_id: "t1", handed_on: addDays(today, -6),
      from_driver_ids: ["d11"], to_driver_ids: ["d1", "d17"], odometer_km: 379_410,
      checklist: { tires: true, lights: true, fluids: true, body: false, trailer: true, docs: true, tools: true, clean: false },
      notes: "Подряпина на правих дверях кабіни, тріщина на дзеркалі. У кабіні брудно.",
      media: [],
    },
    {
      id: "h2", vehicle_id: "v3", trailer_id: "t3", handed_on: addDays(today, -12),
      from_driver_ids: ["d12"], to_driver_ids: ["d3", "d18"], odometer_km: 426_120,
      checklist: { tires: true, lights: true, fluids: true, body: true, trailer: true, docs: true, tools: true, clean: true },
      notes: "Без зауважень.",
      media: [],
    },
    {
      id: "h3", vehicle_id: "v5", trailer_id: "t5", handed_on: today,
      from_driver_ids: ["d5"], to_driver_ids: ["d19"], odometer_km: 512_300,
      checklist: { tires: true, lights: false, fluids: true, body: true, trailer: true, docs: true, tools: true, clean: true },
      notes: "Не горить лівий габарит причепа", media: [], status: "pending", requested_by: "d5",
    },
  ];

  // Вхідні: листи з пошти, які вже пройшли через ШІ.
  const iso = (days: number, hm: string) => `${addDays(today, days)}T${hm}:00+02:00`;
  const gearbox = expenses.find((e) => e.id === "e0-3");
  if (gearbox) Object.assign(gearbox, { source: "email", inbox_id: "m1" });
  const fuelA = trucks[1];
  const fuelB = trucks[3];
  expenses.push(
    { id: "e-mail-1", direction_id: fuelA.direction_id, vehicle_id: fuelA.id, driver_id: null, category: "tires", amount: 2_436.8, currency: "UAH", spent_on: addDays(today, -2), description: "Шинний центр Рівне: шиномонтаж і баланс, 4 колеса", deduct_from_driver: false, source: "email", inbox_id: "m3" },
    { id: "e-mail-2", direction_id: fuelB.direction_id, vehicle_id: fuelB.id, driver_id: null, category: "tires", amount: 1_270, currency: "UAH", spent_on: addDays(today, -2), description: "Шинний центр Рівне: ремонт проколу", deduct_from_driver: false, source: "email", inbox_id: "m3" },
  );
  const t0 = trucks[0];
  const m1Date = gearbox?.spent_on ?? addDays(monthStart, 5);
  const m1Lines: [string, InboxMail["items"][number]["category"], number, string][] = [
    ["Ремонт КПП: заміна синхронізаторів (роботи)", "repair", gearbox?.amount ?? 12_000, "e0-3"],
    ["Синхронізатор 3/4 передачі ZF ×1", "parts", 6_850, "e-m1-2"],
    ["Фільтр паливний MANN WK 1060/5 ×4", "parts", 2_480, "e-m1-3"],
    ["Олива трансмісійна 75W-90, 20 л", "parts", 4_120, "e-m1-4"],
  ];
  const m1Items = m1Lines.map(([description, category, amount, expense_id]) => ({
    plate: "ВС3031НІ", vehicle_id: gearbox?.vehicle_id ?? t0.id, description, category, amount, currency: "UAH", spent_on: m1Date, expense_id,
  }));
  if (gearbox) gearbox.description = `СТО «Трак-Сервіс Рівне»: ${m1Lines[0][0]}`;
  for (const [description, category, amount, id] of m1Lines.slice(1)) {
    expenses.push({ id, direction_id: t0.direction_id, vehicle_id: gearbox?.vehicle_id ?? t0.id, driver_id: null, category, amount, currency: "UAH", spent_on: m1Date, description: `СТО «Трак-Сервіс Рівне»: ${description}`, deduct_from_driver: false, source: "email", inbox_id: "m1" });
  }
  // Наряд з Carbook (так виглядатимуть ремонти після підключення).
  const cb = trucks[3];
  for (const [i, [category, amount, description]] of ([
    ["repair", 2_400, "Carbook №4471: Діагностика пневмосистеми"],
    ["repair", 1_800, "Carbook №4471: Заміна гальмівних колодок, вісь 2"],
    ["parts", 6_400, "Carbook №4471: Колодки гальмівні Knorr (K012) ×2"],
    ["parts", 1_150, "Carbook №4471: Шланг пневматичний 12 мм ×3"],
  ] as const).entries())
    expenses.push({ id: `e-cb-${i}`, direction_id: cb.direction_id, vehicle_id: cb.id, driver_id: null, category, amount, currency: "UAH", spent_on: addDays(today, -6), description, deduct_from_driver: false, source: "carbook", external_id: "cb-demo-4471", supplier: "Трак-Сервіс Рівне" });

  // Рахунок СТО ще не оплачений.
  for (const e of expenses.filter((x) => x.inbox_id === "m1")) Object.assign(e, { unpaid: true, supplier: "СТО «Трак-Сервіс Рівне»" });
  // Гроші без документів: готівка, мийка, дрібний ремонт.
  expenses.push(
    { id: "e-nd-1", direction_id: "np", vehicle_id: trucks[1].id, driver_id: trucks[1].current_driver_id, category: "repair", amount: 4_500, currency: "UAH", spent_on: addDays(today, -4), description: "Автономка: ремонт на виїзді", deduct_from_driver: false, no_document: true, wallet: "Готівка батька" },
    { id: "e-nd-2", direction_id: "np", vehicle_id: trucks[2].id, driver_id: trucks[2].current_driver_id, category: "other", amount: 600, currency: "UAH", spent_on: addDays(today, -3), description: "Мийка фури", deduct_from_driver: false, no_document: true, wallet: "Водій заплатив" },
    { id: "e-nd-3", direction_id: "np", vehicle_id: trucks[0].id, driver_id: null, category: "parts", amount: 800, currency: "UAH", spent_on: addDays(today, -1), description: "Фонарь задній", deduct_from_driver: false, no_document: true, wallet: "Готівка Назара" },
    // Той самий чек шиномонтажу, внесений ще й вручну — програма покаже як можливий дубль.
    { id: "e-dup", direction_id: fuelA.direction_id, vehicle_id: fuelA.id, driver_id: null, category: "tires", amount: 2_436.8, currency: "UAH", spent_on: addDays(today, -1), description: "Шиномонтаж (вручну)", deduct_from_driver: false, wallet: "Картка Назара", receipt_path: null },
  );

  const inbox: InboxMail[] = [
    {
      id: "m0", source_ref: "demo-m0", from_addr: "buh@neo-trans.example", subject: "Акт BC9731TP 01.12–05.12", received_at: iso(-7, "09:20"),
      kind: "act", supplier: null, summary: "Акт(и) від замовника: 1", total: null, status: "done", items: [], files: [{ name: "Акт_BC9731TP.xlsx", path: null }], act_ids: ["act-sample"], note: null,
    },
    {
      id: "m1", source_ref: "demo-m1", from_addr: "office@trak-servis.example", subject: "Рахунок №1287 за ремонт ВС3031НІ", received_at: iso(-8, "16:05"),
      kind: "receipt", supplier: "СТО «Трак-Сервіс Рівне»", summary: "Рахунок за ремонт КПП і запчастини. У шапці — номер ВС 3031 НІ, тож усе записано на неї.", total: m1Items.reduce((s, x) => s + (x.amount ?? 0), 0), status: "done",
      items: m1Items, files: [{ name: "Рахунок_1287.pdf", path: null }], act_ids: [], note: null,
    },
    {
      id: "m2", source_ref: "demo-m2", from_addr: "rivne@intercars.example", subject: "Видаткова накладна 55120", received_at: iso(-1, "11:42"),
      kind: "receipt", supplier: "Inter Cars Україна", summary: "Накладна на запчастини для кількох машин. Номерів машин у документі немає.", total: 11_550, status: "review",
      items: [
        ["Колодки гальмівні Knorr ×2", 5_200],
        ["Фільтр повітряний MANN C 42 1458 ×2", 3_440],
        ["Лампа H7 24V ×10", 1_150],
        ["Щітка склоочисника 650 мм ×4", 1_760],
      ].map(([d, a]) => ({ plate: null, vehicle_id: null, description: d as string, category: "parts" as const, amount: a as number, currency: "UAH", spent_on: addDays(today, -1), expense_id: null })),
      files: [{ name: "Накладна_55120.pdf", path: null }], act_ids: [], note: null,
    },
    {
      id: "m3", source_ref: "demo-m3", from_addr: "service@shina.example", subject: "Шиномонтаж за тиждень", received_at: iso(-1, "08:10"),
      kind: "table", supplier: "Шинний центр Рівне", summary: "Тижневий звіт шиномонтажу: роботи по трьох машинах.", total: 4_656.8, status: "review",
      items: [
        { plate: fuelA.plate.replace(/\s/g, ""), vehicle_id: fuelA.id, description: "Шиномонтаж і баланс, 4 колеса", category: "tires", amount: 2_436.8, currency: "UAH", spent_on: addDays(today, -2), expense_id: "e-mail-1" },
        { plate: fuelB.plate.replace(/\s/g, ""), vehicle_id: fuelB.id, description: "Ремонт проколу", category: "tires", amount: 1_270, currency: "UAH", spent_on: addDays(today, -2), expense_id: "e-mail-2" },
        { plate: "АА9999ХХ", vehicle_id: null, description: "Шиномонтаж, 2 колеса", category: "tires", amount: 950, currency: "UAH", spent_on: addDays(today, -3), expense_id: null },
      ],
      files: [{ name: "shina_week.xlsx", path: null }], act_ids: [], note: null,
    },
    {
      id: "m4", source_ref: "demo-m4", from_addr: "promo@shiny.example", subject: "Знижки на вантажні шини до -20%", received_at: iso(-2, "10:00"),
      kind: "other", supplier: null, summary: "Рекламна розсилка.", total: null, status: "ignored", items: [], files: [], act_ids: [], note: null,
    },
  ];

  const at = (days: number) => `${addDays(today, days)}T09:00:00Z`;
  const changeLog: ChangeLog[] = [
    { id: "l1", entity: "vehicle", entity_id: "v1", field: "current_driver_id", old_value: "Гнатюк Богдан", new_value: "Петренко Олег", changed_by: null, at: at(-6) },
    { id: "l2", entity: "vehicle", entity_id: "v1", field: "second_driver_id", old_value: null, new_value: "Кушнір Денис", changed_by: null, at: at(-6) },
    { id: "l3", entity: "vehicle", entity_id: "v1", field: "trailer_id", old_value: "BC 9917 XT (П-17)", new_value: "BC 1100 XT (П-01)", changed_by: null, at: at(-20) },
    { id: "l4", entity: "vehicle", entity_id: "v1", field: "status", old_value: "Ремонт", new_value: "В рейсі", changed_by: null, at: at(-21) },
    { id: "l5", entity: "rate", entity_id: "np", field: "rate", old_value: "20 UAH/км", new_value: "22 UAH/км для всіх машин з 01.01.2026", changed_by: null, at: "2026-01-01T09:00:00Z" },
    { id: "l6", entity: "rate", entity_id: "np", field: "rate", old_value: null, new_value: "23 UAH/км для AA 5520 TP з 01.10.2026", changed_by: null, at: "2026-10-01T09:00:00Z" },
  ];

  // Рахунки водіїв: штраф з зарплати, аванси, борг з минулого місяця і два записи, що чекають на погодження.
  const now = new Date().toISOString();
  const L = (p: Partial<LedgerEntry> & Pick<LedgerEntry, "id" | "driver_id" | "kind" | "amount" | "on_date">): LedgerEntry => ({
    vehicle_id: null, currency: "UAH", description: null, status: "approved", payer: null, receipt_path: null, expense_id: null,
    source: "admin", created_by: null, created_at: now, decided_by: null, decided_at: now, reject_reason: null, ...p,
  });
  const fine = expenses.find((e) => e.deduct_from_driver);
  const t1 = trucks[1], t2 = trucks[2], t0d = trucks[0];
  const ledger: LedgerEntry[] = [
    ...(fine?.driver_id ? [L({ id: "lg-fine", driver_id: fine.driver_id, vehicle_id: fine.vehicle_id, on_date: fine.spent_on, kind: "deduction", amount: -1_700, description: "Штраф: Штраф за перевищення", expense_id: fine.id })] : []),
    ...(t0d.current_driver_id ? [
      L({ id: "lg-a1", driver_id: t0d.current_driver_id, vehicle_id: t0d.id, on_date: addDays(monthStart, 3), kind: "advance", amount: -5_000, description: "Аванс готівкою" }),
      L({ id: "lg-old", driver_id: t0d.current_driver_id, vehicle_id: t0d.id, on_date: addDays(monthStart, -10), kind: "deduction", amount: -2_400, description: "Ремонт дзеркала з вини водія" }),
      L({ id: "lg-b1", driver_id: t0d.current_driver_id, vehicle_id: t0d.id, on_date: addDays(monthStart, 7), kind: "bonus", amount: 600, description: "Мийка фури за рахунок фірми" }),
    ] : []),
    ...(t1.current_driver_id ? [
      L({ id: "lg-p1", driver_id: t1.current_driver_id, vehicle_id: t1.id, on_date: addDays(today, -1), kind: "reimburse", amount: 600, description: "Мийка", status: "pending", source: "driver", decided_at: null, no_receipt: "later" }),
      L({ id: "lg-c1", driver_id: t1.current_driver_id, vehicle_id: t1.id, on_date: addDays(today, -4), kind: "reimburse", amount: 1_150, description: "Хомути і патрубок", payer: "company", source: "driver", compensated_at: now }),
    ] : []),
    ...(t2.current_driver_id ? [
      L({ id: "lg-p2", driver_id: t2.current_driver_id, vehicle_id: t2.id, on_date: today, kind: "reimburse", amount: 450, description: "Лампа фари H7", status: "pending", source: "telegram", decided_at: null }),
    ] : []),
  ];

  // Проблеми: причіп з поломкою, зчепка «не знаю, що це» і одна вже вирішена.
  const t3 = trucks[3];
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const problems: VehicleProblem[] = [
    { id: "pr-1", scope: "trailer", vehicle_id: t1.id, trailer_id: t1.trailer_id, driver_id: t1.current_driver_id, text: "Не горить лівий габарит і стоп на причепі", photos: [], can_drive: true, status: "open", source: "telegram", created_by: null, created_at: ago(5), resolved_by: null, resolved_at: null, resolution: null },
    { id: "pr-2", scope: "set", vehicle_id: t3.id, trailer_id: t3.trailer_id, driver_id: t3.current_driver_id, text: "Стук ззаду при гальмуванні, не розумію звідки", photos: [], can_drive: false, status: "open", source: "driver", created_by: null, created_at: ago(1), resolved_by: null, resolved_at: null, resolution: null },
    { id: "pr-3", scope: "truck", vehicle_id: t0d.id, trailer_id: t0d.trailer_id, driver_id: t0d.current_driver_id, text: "Горить чек AdBlue", photos: [], can_drive: true, status: "resolved", source: "driver", created_by: null, created_at: at(-5), resolved_by: "nazar@kriltrans.ua", resolved_at: at(-4), resolution: "Замінили датчик рівня AdBlue" },
  ];
  const kmReports: KmReport[] = t2.current_driver_id ? [
    { id: "km-1", driver_id: t2.current_driver_id, vehicle_id: t2.id, month: today.slice(0, 7), km: 7_840, screenshot_path: null, note: null, period_from: `${today.slice(0, 7)}-01`, period_to: `${today.slice(0, 7)}-15`, pay_method: "card", card_number: "5375411234567890", card_holder: "Савчук Ігор", np_paid: 21_300, np_screenshot_path: null, status: "pending", created_at: now, decided_by: null, decided_at: null },
  ] : [];
  // Водій «з бронюванням від НП»: км і виплата пошти вже затверджені.
  const npDriver = drivers.find((x) => x.pay_template_id === "np" && x.id !== t2.current_driver_id && vehicles.some((v) => v.current_driver_id === x.id));
  if (npDriver) kmReports.push({ id: "km-2", driver_id: npDriver.id, vehicle_id: vehicles.find((v) => v.current_driver_id === npDriver.id)?.id ?? null, month: today.slice(0, 7), km: 9_420, screenshot_path: null, note: null, period_from: `${today.slice(0, 7)}-01`, period_to: `${today.slice(0, 7)}-15`, pay_method: "cash", np_paid: 24_800, np_screenshot_path: null, status: "approved", created_at: at(-3), decided_by: "nazar@kriltrans.ua", decided_at: at(-2) });
  // Водій замінив два задні колеса і чекає погодження.
  const tireRequests: TireRequest[] = t2.current_driver_id ? [
    { id: "tr-1", vehicle_id: t2.id, positions: ["2LO", "2LI"], brand: "Michelin X Multi D", size: "315/70 R22.5", year: 2025, is_new: true, km_before: 0, tread_mm: null, old_to: "scrapped", odometer_km: t2.odometer_km, date: today, note: "Порізи на обох, міняли в Житомирі", photo_path: null, driver_id: t2.current_driver_id, status: "pending", created_at: now },
  ] : [];
  // Один водій ще не проходив перший вхід — видно, як працює «перевірте машину».
  for (const x of drivers) x.checked_in_at = x.id === t1.current_driver_id ? null : at(-30);

  // Шини: на кожній машині повний комплект, кілька зношених, одна пробита, кілька на складі.
  const tires: Tire[] = [];
  const tireEvents: TireEvent[] = [];
  const brands = ["Michelin X MultiWay", "Continental HSR2", "Bridgestone R-Steer", "Goodyear KMAX", "Hankook AH31"];
  for (const [vi, v] of vehicles.entries()) {
    if (v.status === "inactive") continue;
    for (const [pi, pos] of wheelPositions(v).entries()) {
      const id = `t-${v.id}-${pos.code}`;
      const front = v.kind === "truck" && pos.axle === 1;
      const installedKm = v.odometer_km ? Math.max(0, v.odometer_km - 20_000 - ((vi * 7 + pi * 13) % 60) * 1_000) : null;
      tires.push({
        id, vehicle_id: v.id, position: pos.code, status: "on",
        brand: brands[(vi + pos.axle) % brands.length],
        size: v.kind === "trailer" ? "215/75 R17.5" : front ? "385/55 R22.5" : "315/70 R22.5",
        serial: `DOT ${String(10 + ((vi + pi) % 40)).padStart(2, "0")}2${3 + (pi % 3)}`,
        installed_on: addDays(today, -120 - ((vi * 11 + pi * 5) % 200)), installed_km: installedKm, km_before: (pi % 3) * 15_000,
        tread_mm: vi === 2 && pi === 0 ? 4.2 : Math.round((6 + ((vi * 3 + pi * 7) % 100) / 10) * 10) / 10, notes: null,
        kind: "tire", year: 2021 + ((vi + pi) % 4), supplier: ["Інтер Шина", "Шинний центр Рівне", "Profi Tyres"][(vi + pi) % 3],
      });
    }
  }
  const punctured = tires.find((t) => t.vehicle_id === trucks[0].id && t.position === "2RO");
  if (punctured)
    tireEvents.push({ id: "te1", tire_id: punctured.id, vehicle_id: trucks[0].id, position: "2RO", date: addDays(today, -1), kind: "puncture", odometer_km: trucks[0].odometer_km, note: "Цвях, тримає тиск погано", photo_path: null, by: trucks[0].current_driver_id ? drivers.find((x) => x.id === trucks[0].current_driver_id)?.full_name ?? null : null, source: "driver", created_at: now });
  const stockItem = (p: Partial<Tire> & Pick<Tire, "id">): Tire => ({
    vehicle_id: null, position: null, status: "stock", brand: null, size: null, serial: null, installed_on: null, installed_km: null,
    km_before: 0, tread_mm: null, notes: null, kind: "tire", year: null, price: null, supplier: null, added_on: addDays(today, -20), ...p,
  });
  tires.push(
    stockItem({ id: "t-stock-1", brand: "Michelin X MultiWay", size: "315/70 R22.5", serial: "DOT 4825", year: 2025, tread_mm: 16, notes: "Нова", price: 14_800, supplier: "Інтер Шина", added_on: addDays(today, -6) }),
    stockItem({ id: "t-stock-2", brand: "Continental HSR2", size: "385/55 R22.5", serial: "DOT 3124", year: 2024, tread_mm: 9.5, km_before: 42_000, notes: "Знята з BC 4417, ціла" }),
    stockItem({ id: "t-stock-3", brand: "Hankook TL10+", size: "215/75 R17.5", year: 2025, tread_mm: 12, price: 6_900, supplier: "Profi Tyres", notes: "Для причепа" }),
    stockItem({ id: "t-stock-4", brand: "Hankook TL10+", size: "215/75 R17.5", year: 2025, tread_mm: 12, price: 6_900, supplier: "Profi Tyres", notes: "Для причепа" }),
    stockItem({ id: "t-rim-1", kind: "rim", brand: "Alcoa Dura-Bright", size: "22.5×9.00", year: 2023, price: 11_500, supplier: "Інтер Шина" }),
    stockItem({ id: "t-rim-2", kind: "rim", brand: "Сталевий диск", size: "17.5×6.00", year: 2022, notes: "Знятий з причепа П-04" }),
    stockItem({ id: "t-wheel-1", kind: "wheel", brand: "Bridgestone R-Steer", size: "385/65 R22.5", year: 2023, tread_mm: 8, km_before: 61_000, notes: "Запаска в зборі" }),
    stockItem({ id: "t-repair-1", status: "repair", brand: "Goodyear KMAX", size: "315/70 R22.5", year: 2022, tread_mm: 7, km_before: 88_000, notes: "Порізи на боковині, у вулканізації" }),
  );


  const part = (p: Partial<Part> & Pick<Part, "id" | "name">): Part => ({
    category: null, qty: 1, unit: "шт", price: null, supplier: null, notes: null, added_on: addDays(today, -10), ...p,
  });
  const parts: Part[] = [
    part({ id: "p-1", name: "Фара", spec: "ліва LED, DAF XF 106", brand: "Hella", category: "Світло", qty: 1, price: 9_400, supplier: "Авто-Захід" }),
    part({ id: "p-2", name: "Ліхтар задній", spec: "причепа", brand: "Aspöck", category: "Світло", qty: 3, price: 1_250, supplier: "Профі Трак" }),
    part({ id: "p-3", name: "Патрубок", spec: "інтеркулера", brand: "Febi", category: "Патрубки й шланги", qty: 2, price: 2_100, supplier: "Авто-Захід" }),
    part({ id: "p-4", name: "Фільтр", spec: "паливний", brand: "MANN", category: "Фільтри", qty: 6, price: 780, supplier: "Профі Трак", added_on: addDays(today, -3), min_qty: 2, price_history: [{ date: addDays(today, -60), price: 720, qty: 4, supplier: "Авто-Захід" }, { date: addDays(today, -3), price: 780, qty: 6, supplier: "Профі Трак" }] }),
    part({ id: "p-5", name: "Фільтр", spec: "повітряний C 25 860", brand: "MANN", category: "Фільтри", qty: 1, price: 2_350, min_qty: 1 }),
    part({ id: "p-6", name: "Масло", spec: "моторне 10W-40", brand: "Shell Rimula", category: "Масла й рідини", qty: 40, unit: "л", price: 190, min_qty: 40, price_history: [{ date: addDays(today, -45), price: 205, qty: 60, supplier: "Профі Трак" }, { date: addDays(today, -10), price: 190, qty: 40, supplier: "Профі Трак" }] }),
    part({ id: "p-7", name: "Болти", spec: "колісні M22", category: "Кріплення", qty: 0, unit: "шт", price: 95, notes: "Закінчились — дозамовити", min_qty: 10 }),
    part({ id: "p-8", name: "Фільтр", spec: "масляний", brand: "Fleetguard", category: "Фільтри", qty: 5, price: 640, min_qty: 2 }),
    part({ id: "p-9", name: "Датчик", spec: "ABS", brand: "Wabco", category: "Електрика", qty: 1, price: 1_480, min_qty: 2 }),
    part({ id: "p-10", name: "Антифриз", spec: "G12", brand: "Total", category: "Масла й рідини", qty: 20, unit: "л", price: 115, min_qty: 20 }),
  ];

  // Європа на паузі: один приклад рейсу, щоб було видно, як це працюватиме.
  const eu = vehicles.find((v) => v.kind === "truck" && v.direction_id === "eu");
  const euTrips: Trip[] = eu ? [{
    id: "trip-1", direction_id: "eu", vehicle_id: eu.id, trailer_id: eu.trailer_id, driver_ids: [eu.current_driver_id, eu.second_driver_id].filter((x): x is string => Boolean(x)),
    client: "Spedition Muster GmbH", cmr_number: "UA 0047312", cmr_path: null, load_place: "Львів, UA", unload_place: "Нюрнберг, DE",
    countries: ["UA", "PL", "DE"], load_date: addDays(today, -9), unload_date: addDays(today, -6), km: 1_420, freight: 2_350, currency: "EUR",
    permit: "CEMT 2026 №118", invoice_number: "INV-2026-031", status: "invoiced", notes: null,
  }] : [];

  return {
    owners,
    partner_users: [{ id: "pu-1", email: "petro@example.com", name: "Петро Коваленко", owner_id: "partner-demo" }] satisfies PartnerUser[],
    app_admins: [
      { id: "aa-1", email: "nazar@example.com", name: "Назар", is_head: true },
      { id: "aa-2", email: "marian@example.com", name: "Марян", is_head: false },
    ] satisfies AppAdmin[],
    directions,
    drivers,
    vehicles,
    documents,
    expenses,
    km_rates: kmRates,
    income,
    acts,
    act_lines: actLines,
    inbox,
    handovers,
    change_log: changeLog,
    calendar_events: events,
    reminder_log: [] as { document_id: string; stage: number }[],
    vehicle_direction_history: [] as Record<string, unknown>[],
    driver_ledger: ledger,
    payslips: [] as Payslip[],
    month_closes: [] as MonthClose[],
    tires,
    tire_events: tireEvents,
    trips: euTrips,
    problems,
    km_reports: kmReports,
    parts,
    tire_requests: tireRequests,
    tg_links: [
      { id: "tg-1", role: "admin", code: null, chat_id: "100001", tg_user_id: "100001", tg_username: "nazar", driver_id: null, name: "Назар", email: "nazar@kriltrans.ua", active: true, created_at: at(-3), linked_at: at(-3) },
      ...(t2.current_driver_id ? [{ id: "tg-2", role: "driver" as const, code: null, chat_id: "200002", tg_user_id: "200002", tg_username: null, driver_id: t2.current_driver_id, name: drivers.find((x) => x.id === t2.current_driver_id)?.full_name ?? "Водій", email: null, active: true, created_at: at(-2), linked_at: at(-2) }] : []),
    ] as TgLink[],
    tg_sessions: [] as TgSession[],
    tg_notices: [] as TgNotice[],
  };
}
