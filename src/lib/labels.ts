import type {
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

export const DRIVER_STATUS: Record<DriverStatus, { label: string; tone: string }> = {
  working: { label: "Працює", tone: "bg-emerald-100 text-emerald-800" },
  rest: { label: "Відпочиває", tone: "bg-sky-100 text-sky-800" },
  vacation: { label: "Відпустка", tone: "bg-violet-100 text-violet-800" },
  sick: { label: "Лікарняний", tone: "bg-amber-100 text-amber-800" },
  inactive: { label: "Не працює", tone: "bg-zinc-200 text-zinc-700" },
};

export const VEHICLE_KIND: Record<VehicleKind, string> = {
  truck: "Тягач / фура",
  trailer: "Причіп",
};

export const EXPENSE_CATEGORY: Record<ExpenseCategory, string> = {
  fuel: "Пальне",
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
];
