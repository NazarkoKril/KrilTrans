import { addDays, todayKyiv } from "./domain";
import type {
  CalendarEvent,
  Direction,
  DocumentRecord,
  Driver,
  Expense,
  KmRate,
  Mileage,
  Vehicle,
  VehicleStatus,
} from "./types";

/**
 * Демо-дані: показуються, поки не підключено Supabase.
 * Номери й імена вигадані.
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
    "Поліщук Максим",
  ];
  const driverStatuses: Driver["status"][] = ["working", "working", "working", "rest", "working", "vacation"];
  const drivers: Driver[] = names.map((full_name, i) => ({
    id: `d${i + 1}`,
    full_name,
    phone: `+380 67 ${String(1000000 + i * 7919).slice(0, 3)} ${String(10 + i).padStart(2, "0")} ${String(30 + i)}`,
    telegram_chat_id: null,
    direction_id: i >= 14 ? "eu" : "np",
    status: driverStatuses[i % driverStatuses.length],
    pay_note: i % 2 ? "2,2 грн/км" : "Фіксована ставка + добові",
    notes: null,
  }));

  const codes = ["3031", "4417", "5520", "1208", "7733", "2690", "8812", "3305", "6147", "9021", "1576", "4888", "7402", "5639", "0915", "2274"];
  const makes = [["DAF", "XF 480"], ["MAN", "TGX 18.470"], ["Volvo", "FH 460"], ["Renault", "T 480"], ["Scania", "R 450"]];
  const statusCycle: VehicleStatus[] = ["on_trip", "on_trip", "rest", "on_trip", "waiting", "on_trip", "repair", "on_trip"];
  const vehicles: Vehicle[] = codes.map((code, i) => {
    const [make, model] = makes[i % makes.length];
    const odometer = 380_000 + i * 23_517;
    return {
      id: `v${i + 1}`,
      plate: `${i % 3 === 0 ? "BC" : "AA"} ${code} ${["HI", "KX", "TP", "EM"][i % 4]}`,
      short_code: code,
      kind: "truck",
      make,
      model,
      year: 2016 + (i % 7),
      vin: `XLRTE47MS0E${String(612000 + i * 37)}`,
      direction_id: i >= 14 ? "eu" : "np",
      status: i === 13 ? "inactive" : statusCycle[i % statusCycle.length],
      current_driver_id: i === 4 || i === 13 ? null : `d${i + 1}`,
      odometer_km: odometer,
      next_service_km: odometer + (i % 4 === 0 ? 600 + i * 90 : 12_000 + i * 300),
      notes: null,
    };
  });

  // Терміни документів розкидані так, щоб були і прострочені, і ті, що скоро закінчуються.
  const offsets = [120, 9, 200, 45, -3, 13, 300, 6, 80, 160, 30, 250];
  const documents: DocumentRecord[] = [];
  vehicles.forEach((v, i) => {
    const types = ["ОСЦПВ (автоцивілка)", "Обов'язковий технічний контроль", "Калібрування тахографа"];
    types.forEach((t, j) => {
      documents.push({
        id: `doc-v${i + 1}-${j}`,
        owner_type: "vehicle",
        vehicle_id: v.id,
        driver_id: null,
        doc_type: t,
        number: `${["ЕР", "ТК", "ТХ"][j]}-${200000 + i * 131 + j}`,
        issued_on: addDays(today, -300),
        expires_on: addDays(today, offsets[(i * 5 + j * 7) % offsets.length] + (j === 1 ? 3 : 0)),
        file_path: null,
        notes: null,
        archived_at: null,
      });
    });
  });
  drivers.forEach((d, i) => {
    ["Посвідчення водія", "Медична довідка"].forEach((t, j) => {
      documents.push({
        id: `doc-d${i + 1}-${j}`,
        owner_type: "driver",
        vehicle_id: null,
        driver_id: d.id,
        doc_type: t,
        number: `${["ВХ", "МД"][j]}${100000 + i * 97}`,
        issued_on: addDays(today, -700),
        expires_on: addDays(today, j === 0 ? 400 + i * 30 : offsets[(i + 5) % offsets.length] + 40),
        file_path: null,
        notes: null,
        archived_at: null,
      });
    });
  });

  const expenses: Expense[] = [];
  vehicles.forEach((v, i) => {
    if (v.status === "inactive") return;
    const currency = v.direction_id === "eu" ? "EUR" : "UAH";
    const k = currency === "EUR" ? 0.024 : 1;
    expenses.push(
      { id: `e${i}-1`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: v.current_driver_id, category: "fuel", amount: Math.round((38_000 + i * 1_250) * k), currency, spent_on: addDays(monthStart, 2), description: "Заправки за тиждень", deduct_from_driver: false },
      { id: `e${i}-2`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: v.current_driver_id, category: "fuel", amount: Math.round((41_500 + i * 900) * k), currency, spent_on: addDays(monthStart, 8), description: "Заправки за тиждень", deduct_from_driver: false },
    );
    if (i % 3 === 0)
      expenses.push({ id: `e${i}-3`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: null, category: "repair", amount: Math.round((12_000 + i * 2_000) * k), currency, spent_on: addDays(monthStart, 5), description: i === 0 ? "Ремонт коробки передач" : "Заміна гальмівних колодок", deduct_from_driver: false });
    if (i === 2)
      expenses.push({ id: `e${i}-4`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: v.current_driver_id, category: "fines", amount: 1_700, currency, spent_on: addDays(monthStart, 6), description: "Штраф за перевищення", deduct_from_driver: true });
  });

  const kmRates: KmRate[] = [
    { id: "r1", direction_id: "np", vehicle_id: null, rate_per_km: 42, currency: "UAH", valid_from: "2026-01-01" },
    { id: "r2", direction_id: "eu", vehicle_id: null, rate_per_km: 1.15, currency: "EUR", valid_from: "2026-01-01" },
  ];

  const mileage: Mileage[] = [];
  const daysSoFar = Math.max(1, Number(today.slice(8, 10)));
  vehicles.forEach((v, i) => {
    if (v.status === "inactive") return;
    for (let d = 0; d < daysSoFar; d++) {
      if ((d + i) % 7 === 6) continue; // вихідний
      mileage.push({ id: `m${i}-${d}`, direction_id: v.direction_id, vehicle_id: v.id, driver_id: v.current_driver_id, on_date: addDays(monthStart, d), km: 520 + ((i * 37 + d * 53) % 260), note: null });
    }
  });

  const events: CalendarEvent[] = [
    { id: "c1", kind: "repair", title: "Ремонт коробки", vehicle_id: "v1", driver_id: null, starts_on: addDays(today, 3), ends_on: addDays(today, 4), original_starts_on: addDays(today, 0), done: false, notes: "Перенесли: водій був у рейсі" },
    { id: "c2", kind: "service", title: "ТО-2, заміна масла", vehicle_id: "v5", driver_id: null, starts_on: addDays(today, 1), ends_on: null, original_starts_on: null, done: false, notes: null },
    { id: "c3", kind: "shift", title: "Зміна водіїв", vehicle_id: "v3", driver_id: "d3", starts_on: addDays(today, 2), ends_on: null, original_starts_on: null, done: false, notes: null },
    { id: "c4", kind: "vacation", title: "Відпустка", vehicle_id: null, driver_id: "d6", starts_on: addDays(today, -2), ends_on: addDays(today, 12), original_starts_on: null, done: false, notes: "Заміняє: Гнатюк Богдан" },
    { id: "c5", kind: "repair", title: "Заміна ресори", vehicle_id: "v7", driver_id: null, starts_on: addDays(today, 0), ends_on: addDays(today, 1), original_starts_on: null, done: false, notes: null },
    { id: "c6", kind: "service", title: "Калібрування тахографа", vehicle_id: "v9", driver_id: null, starts_on: addDays(today, 9), ends_on: null, original_starts_on: null, done: false, notes: null },
  ];

  return {
    directions,
    drivers,
    vehicles,
    documents,
    expenses,
    km_rates: kmRates,
    mileage,
    calendar_events: events,
    reminder_log: [] as { document_id: string; stage: number }[],
    vehicle_direction_history: [] as Record<string, unknown>[],
  };
}
