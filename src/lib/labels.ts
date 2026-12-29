import type {
  Coupling,
  DriverStatus,
  EventKind,
  ExpenseCategory,
  VehicleKind,
  VehicleStatus,
} from "./types";

export const VEHICLE_STATUS: Record<VehicleStatus, { label: string; tone: string }> = {
  on_trip: { label: "В рейсі", tone: "bg-emerald-100 text-emerald-800" },
  rest: { label: "Відпочинок", tone: "bg-sky-100 text-sky-800" },
  waiting: { label: "Очікування", tone: "bg-amber-100 text-amber-800" },
  repair: { label: "Ремонт", tone: "bg-rose-100 text-rose-800" },
  inactive: { label: "Не в роботі", tone: "bg-zinc-200 text-zinc-700" },
};

/** Куди дівається причіп, який зняли з фури. */
export type TrailerOut = "free" | "repair" | "sale" | "sold" | "other";
export const TRAILER_OUT: Record<TrailerOut, { label: string; status: VehicleStatus }> = {
  free: { label: "Вільний, стоїть", status: "waiting" },
  repair: { label: "На ремонт", status: "repair" },
  sale: { label: "На продаж", status: "inactive" },
  sold: { label: "Продано", status: "inactive" },
  other: { label: "Інше", status: "inactive" },
};

export const DRIVER_STATUS: Record<DriverStatus, { label: string; tone: string }> = {
  working: { label: "Працює", tone: "bg-emerald-100 text-emerald-800" },
  rest: { label: "Відпочиває", tone: "bg-sky-100 text-sky-800" },
  vacation: { label: "Відпустка", tone: "bg-violet-100 text-violet-800" },
  sick: { label: "Лікарняний", tone: "bg-amber-100 text-amber-800" },
  inactive: { label: "Не працює", tone: "bg-zinc-200 text-zinc-700" },
};

export const VEHICLE_KIND: Record<VehicleKind, string> = {
  truck: "БДФ",
  trailer: "БДФ-причіп",
};

export const COUPLING: Record<Coupling, string> = {
  turntable: "Поворотний круг",
  drawbar: "Шток (центральна вісь)",
  other: "Інше",
};

/** Пункти чек-листа при передачі машини. */
export const HANDOVER_CHECKS: Record<string, string> = {
  tires: "Шини і диски",
  lights: "Світло і сигнали",
  fluids: "Олива, антифриз, AdBlue",
  body: "Кабіна і кузов без нових пошкоджень",
  trailer: "Причіп, з'єднання, тент",
  docs: "Документи на місці",
  tools: "Інструмент, аптечка, вогнегасник",
  clean: "Чистота в кабіні",
};

/** Назви полів для історії змін. */
export const FIELD_LABEL: Record<string, string> = {
  trailer_out: "Причіп знято",
  owner_id: "Власник",
  expense: "Витрата",
  status: "Статус",
  current_driver_id: "Водій 1",
  second_driver_id: "Водій 2",
  trailer_id: "Причіп",
  direction_id: "Напрямок",
  odometer_km: "Пробіг",
  next_service_km: "Наступне ТО",
  data: "Дані",
  rate: "Ставка за км",
  handover: "Передача машини",
  photo: "Фото",
};

export const EXPENSE_CATEGORY: Record<ExpenseCategory, string> = {
  fuel: "Пальне (лише Європа)",
  repair: "Ремонт",
  parts: "Запчастини",
  tires: "Шини",
  fines: "Штрафи",
  insurance: "Страховка",
  salary: "Зарплата",
  tolls: "Дороги / збори",
  other: "Інше",
};

export const EVENT_KIND: Record<EventKind, { label: string; tone: string }> = {
  repair: { label: "Ремонт", tone: "bg-rose-100 text-rose-800" },
  service: { label: "ТО", tone: "bg-orange-100 text-orange-800" },
  shift: { label: "Зміна водіїв", tone: "bg-emerald-100 text-emerald-800" },
  vacation: { label: "Відпустка", tone: "bg-violet-100 text-violet-800" },
  other: { label: "Інше", tone: "bg-zinc-200 text-zinc-700" },
};

/** Стандартний перелік документів. Можна вибрати зі списку або ввести свій. */
export const VEHICLE_DOC_TYPES = [
  "Техпаспорт (свідоцтво про реєстрацію)",
  "ОСЦПВ (автоцивілка)",
  "КАСКО",
  "Обов'язковий технічний контроль",
  "Калібрування тахографа",
  "Ліцензійна картка",
  "Зелена карта",
  "Договір лізингу / оренди",
  // Європа
  "Дозвіл CEMT",
  "Разовий дозвіл (країна)",
  "Свідоцтво ЄКМТ про відповідність (EURO-клас)",
  "Свідоцтво про допуск до перевезень під митними печатками (TIR)",
  "Карнет TIR",
  "Бортовий пристрій / віньєтка (Toll Collect, viaTOLL, HU-GO…)",
];

export const DRIVER_DOC_TYPES = [
  "Посвідчення водія",
  "Медична довідка",
  "Паспорт / ID-картка",
  "Закордонний паспорт",
  "Картка водія для тахографа",
  "Свідоцтво ADR",
  "Свідоцтво CPC (код 95)",
  "Трудовий договір",
  // Європа
  "Біометричний паспорт",
  "Віза / дозвіл на роботу",
  "Посвідчення про відрядження / A1",
  "Міжнародне посвідчення водія",
];

/** Категорії для вибору у формах. Пальне для Нової пошти закриває замовник, тому його тут немає. */
export const EXPENSE_CHOICES = Object.entries(EXPENSE_CATEGORY).filter(([k]) => k !== "fuel") as [import("./types").ExpenseCategory, string][];

/** Підказки «звідки платили». Імена нашої родини партнерові не показуємо. */
export const wallets = (org: string) => (org === "main" ? ["Готівка Назара", "Готівка Маряна", "Картка Назара", "Картка Маряна", "Рахунок фірми", "Водій заплатив"] : ["Готівка", "Картка", "Рахунок фірми", "Водій заплатив"]);
