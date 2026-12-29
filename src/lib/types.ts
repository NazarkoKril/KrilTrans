export type DirectionId = "np" | "eu";
export type DirectionFilter = DirectionId | "all";

export interface Direction {
  id: DirectionId;
  name: string;
  currency: string;
  color: string;
}

export type VehicleKind = "truck" | "trailer";
export type VehicleStatus = "on_trip" | "rest" | "waiting" | "repair" | "inactive";
export type DriverStatus = "working" | "rest" | "vacation" | "sick" | "inactive";

export type Coupling = "turntable" | "drawbar" | "other";

/** Фура (БДФ) або причіп (БДФ-причіп). */
export interface Vehicle {
  id: string;
  plate: string;
  alias: string | null;
  kind: VehicleKind;
  make: string | null;
  model: string | null;
  year: number | null;
  vin: string | null;
  color: string | null;
  direction_id: DirectionId;
  status: VehicleStatus;
  photo_path: string | null;
  /** Галерея: усі фото машини; головне — photo_path. */
  photos?: string[];
  notes: string | null;
  // фура
  power_hp: number | null;
  adblue: boolean | null;
  tank1_l: number | null;
  tank2_l: number | null;
  current_driver_id: string | null;
  second_driver_id: string | null;
  trailer_id: string | null;
  odometer_km: number | null;
  next_service_km: number | null;
  gps_source: string | null;
  /** Чия машина: id з таблиці owners. Порожньо — ще не вказано. */
  owner_id?: string | null;
  /** Кабінет, якому належить машина: "main" або id партнера. */
  org_id?: string;
  /** Адмін дозволив показувати цю машину на GPS у кабінеті партнера. */
  gps_ok?: boolean;
  /** Схема коліс: кількість коліс з кожного боку на кожній осі, напр. [1, 2, 1]. */
  tire_layout?: number[] | null;
  // причіп
  axles: number | null;
  coupling: Coupling | null;
}

/** Власник фур: наш (Назар, Марян) або партнер зі своїм окремим кабінетом. */
export interface Owner {
  id: string;
  name: string;
  kind: "own" | "partner";
  note: string | null;
  sort: number;
  /** Партнер: чи ведемо його фури як свої. false — вони лише в його кабінеті. */
  shared?: boolean;
  /** Партнер: його фури на нашій карті; гроші в наших підсумках; зарплату водіїв і місяць ведемо ми. */
  share_gps?: boolean;
  share_money?: boolean;
  share_pay?: boolean;
}

/** Вхід партнера: пошта, з якою він бачить лише кабінет свого власника. */
export interface PartnerUser {
  id: string;
  email: string;
  name: string;
  owner_id: string;
}

/** Адмін нашої фірми. Головний (is_head) дає і забирає доступи. */
export interface AppAdmin {
  id: string;
  email: string;
  name: string | null;
  is_head: boolean;
}

export interface Driver {
  /** Кабінет: "main" або id партнера. */
  org_id?: string;
  id: string;
  /** Картка нашого водія в кабінеті партнера, поки він їздить на фурі партнера: id нашої картки. */
  linked_driver_id?: string | null;
  full_name: string;
  phone: string | null;
  telegram_chat_id: string | null;
  direction_id: DirectionId | null;
  status: DriverStatus;
  pay_note: string | null;
  /** Як водій хоче отримувати зарплату (останній вибір). */
  pay_method?: "cash" | "card" | null;
  card_number?: string | null;
  card_holder?: string | null;
  notes: string | null;
  /** Своя ставка водія, грн за км. Якщо задано шаблон, замінює ставку шаблону лише для цього водія. */
  km_rate?: number | null;
  /** Шаблон зарплати: «З бронюванням від НП», «Не від НП», «Своє бронювання»… */
  pay_template_id?: string | null;
  /** Своє фіксоване відрахування за місяць (замість того, що в шаблоні). */
  pay_deduction?: number | null;
  /** Пошта для входу в кабінет водія. */
  email?: string | null;
  /** Коли водій пройшов перший вхід і прийняв машину («перевірте машину»). */
  checked_in_at?: string | null;
  /** Водій каже, що він на іншій фурі, ніж у програмі; чекає, поки адмін підтвердить. */
  requested_vehicle_id?: string | null;
}

export type DocumentOwner = "vehicle" | "driver";

export interface DocumentRecord {
  id: string;
  owner_type: DocumentOwner;
  vehicle_id: string | null;
  driver_id: string | null;
  doc_type: string;
  number: string | null;
  issued_on: string | null;
  expires_on: string | null;
  file_path: string | null;
  notes: string | null;
  archived_at: string | null;
  replaced_by?: string | null;
}

export type ExpenseCategory =
  | "fuel"
  | "repair"
  | "parts"
  | "tires"
  | "fines"
  | "insurance"
  | "salary"
  | "tolls"
  | "other";

export interface Expense {
  id: string;
  direction_id: DirectionId;
  vehicle_id: string | null;
  driver_id: string | null;
  category: ExpenseCategory;
  amount: number;
  currency: string;
  spent_on: string;
  description: string | null;
  deduct_from_driver: boolean;
  /** Звідки запис: вручну, з пошти (ШІ прочитав чек) чи завантажений файл. */
  source?: "manual" | "email" | "upload" | "carbook" | "stock";
  /** Номер запису в іншій системі (наряд Carbook), щоб не завантажити двічі. */
  external_id?: string | null;
  inbox_id?: string | null;
  /** Фото чека чи рахунку. */
  receipt_path?: string | null;
  /** Свідомо записано без чека чи рахунку. */
  no_document?: boolean;
  /** Звідки платили: «Готівка Маряна», «Картка Назара», «Рахунок ФОП»… */
  wallet?: string | null;
  /** Постачальник чи СТО — для боргів. */
  supplier?: string | null;
  /** true — рахунок ще не оплачений (в борг). */
  unpaid?: boolean;
  /** Перевірено людиною: це не дубль іншого чека. */
  dup_ok?: boolean;
}

export interface KmRate {
  id: string;
  direction_id: DirectionId;
  vehicle_id: string | null;
  rate_per_km: number;
  currency: string;
  valid_from: string;
}

/** Дохід за період: закриті км і сума з тижневого звіту Нової пошти. */
export interface Income {
  id: string;
  direction_id: DirectionId;
  vehicle_id: string;
  period_from: string;
  period_to: string;
  km: number;
  amount: number | null;
  source: "manual" | "np_report" | "act" | "trip";
  note: string | null;
  /** Акт, з якого взято цей дохід. */
  act_id?: string | null;
  /** Рейс (Європа), з якого взято цей дохід. */
  trip_id?: string | null;
}

export type ActStatus = "ok" | "review" | "confirmed" | "rejected";

/** Акт наданих послуг від замовника (приходить листом раз на період). */
export interface Act {
  id: string;
  direction_id: DirectionId | null;
  vehicle_id: string | null;
  plate: string | null;
  car: string | null;
  customer: string | null;
  contract: string | null;
  period_from: string | null;
  period_to: string | null;
  km: number;
  total: number | null;
  status: ActStatus;
  issues: string[];
  source: "email" | "upload";
  /** Ідентифікатор листа Gmail, щоб не завантажити той самий акт двічі. */
  source_ref: string | null;
  email_subject: string | null;
  file_name: string | null;
  file_path: string | null;
  received_at: string;
}

export interface ActLineRow {
  id: string;
  act_id: string;
  n: number;
  route: string;
  qty: number;
  price: number;
  amount: number;
  kind: "km" | "service";
  date_from: string | null;
  date_to: string | null;
}

export interface MediaItem {
  path: string;
  kind: "photo" | "video";
}

export interface Handover {
  id: string;
  vehicle_id: string;
  trailer_id: string | null;
  handed_on: string;
  from_driver_ids: string[];
  to_driver_ids: string[];
  odometer_km: number | null;
  checklist: Record<string, boolean>;
  notes: string | null;
  media: MediaItem[];
  /** Передачу оформив водій — чекає, поки адмін підтвердить. Без значення — проведено. */
  status?: "pending" | "done" | "rejected" | null;
  requested_by?: string | null;
}

export interface ChangeLog {
  id: string;
  entity: "vehicle" | "driver" | "rate" | "act" | "ledger" | "month";
  entity_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  changed_by: string | null;
  at: string;
}

export type EventKind = "repair" | "service" | "shift" | "vacation" | "other";

export interface CalendarEvent {
  id: string;
  kind: EventKind;
  title: string;
  vehicle_id: string | null;
  driver_id: string | null;
  starts_on: string;
  ends_on: string | null;
  original_starts_on: string | null;
  done: boolean;
  notes: string | null;
  /** Запит водія (відпустка): чекає на рішення адміна. Без значення — затверджено. */
  status?: "pending" | "approved" | "rejected" | null;
}

export type InboxStatus = "done" | "review" | "ignored";

/** Один рядок, який ШІ знайшов у листі: витрата на конкретну машину (або ще без машини). */
export interface InboxItem {
  plate: string | null;
  vehicle_id: string | null;
  description: string;
  category: ExpenseCategory;
  amount: number | null;
  currency: string;
  spent_on: string | null;
  /** Створена витрата; null — ще не рознесено. */
  expense_id: string | null;
  /** Позиція пішла на склад: що там створено (шини чи запчастина). */
  stock_ids?: string[] | null;
}

/** Лист з пошти, який пройшов через програму. */
export interface InboxMail {
  id: string;
  source_ref: string;
  from_addr: string | null;
  subject: string | null;
  received_at: string;
  kind: "receipt" | "table" | "act" | "other" | "unknown";
  supplier: string | null;
  summary: string | null;
  /** «Разом до сплати» з документа — щоб бачити, чи все розподілено. */
  total: number | null;
  status: InboxStatus;
  items: InboxItem[];
  files: { name: string; path: string | null }[];
  act_ids: string[];
  note: string | null;
}

// ---------- рахунок водія і зарплата ----------

export type LedgerKind =
  | "km_pay" // нараховано за км (при закритті місяця)
  | "reimburse" // водій заплатив за фірму
  | "bonus" // доплата, премія, мийка за рахунок фірми
  | "advance" // видано аванс чи готівку на дорогу
  | "deduction" // штраф, ремонт з вини водія
  | "payout" // виплачено зарплату
  | "correction"; // виправлення помилки (+ чи −)

export type LedgerStatus = "pending" | "approved" | "rejected";

/** Один запис у рахунку водія. amount > 0 — фірма винна водію, < 0 — водій отримав чи винен. */
export interface LedgerEntry {
  id: string;
  driver_id: string;
  vehicle_id: string | null;
  on_date: string;
  kind: LedgerKind;
  amount: number;
  currency: string;
  description: string | null;
  status: LedgerStatus;
  /** Для «водій заплатив»: за чий рахунок вирішив адмін. */
  payer: "company" | "driver" | null;
  receipt_path: string | null;
  /** Витрата фури, створена з цього запису. */
  expense_id: string | null;
  source: "admin" | "driver" | "telegram" | "auto";
  created_by: string | null;
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
  reject_reason: string | null;
  /**
   * Фірма вже віддала водію гроші на місці (компенсовано одразу).
   * Такий запис більше не додається до виплати.
   */
  compensated_at?: string | null;
  /** Чека немає: «later» — водій дошле пізніше, «not_given» — чека не дали (є фото покупки). */
  no_receipt?: "later" | "not_given" | null;
}

/**
 * Шаблон нарахування зарплати. Рахується так:
 * км × ставка − фіксоване відрахування за місяць − те, що Нова пошта виплатила водію сама.
 */
/** Шаблон конструктора таблиць або запис в історії зроблених файлів. */
export interface SavedTable {
  org_id?: string;
  id: string;
  kind: "template" | "history";
  name: string;
  note: string | null;
  /** Налаштування таблиці, без місяця (див. table-config.ts). */
  query: string;
  month: string | null;
  formats: string | null;
  row_count: number | null;
  /** Готова таблиця такою, якою її зробили. */
  snapshot: import("./reports").Report | null;
  created_by: string | null;
  created_at: string;
}

export interface PayTemplate {
  org_id?: string;
  id: string;
  name: string;
  /** Ставка, грн за км. */
  km_rate: number;
  /** Фіксовано мінус за місяць (напр. 15 500), якщо водій працював. */
  monthly_deduction: number;
  /** Нова пошта платить водію частину зарплати сама: водій шле суму і скрін, ми її віднімаємо. */
  np_offset: boolean;
  note: string | null;
  sort: number;
}

export interface PayslipLine {
  date: string;
  kind: LedgerKind;
  description: string;
  amount: number;
}

/** Розрахунковий лист: знімок на момент закриття місяця, потім не змінюється. */
export interface Payslip {
  id: string;
  driver_id: string;
  month: string;
  currency: string;
  km: number;
  km_rate: number | null;
  km_pay: number;
  opening: number;
  plus: number;
  minus: number;
  closing: number;
  lines: PayslipLine[];
  closed_at: string;
  closed_by: string | null;
}

/** Закритий місяць: цифри зафіксовано, нові записи йдуть у наступний. */
export interface MonthClose {
  id: string;
  month: string;
  closed_at: string;
  closed_by: string | null;
  summary: { revenue: number; expenses: number; no_document: number; debts: number; payroll: number };
}

// ---------- шини ----------

export type TireStatus = "on" | "stock" | "repair" | "scrapped";

/** Заміна кількох коліс: адмін робить одразу, водій — надсилає на погодження. */
export interface TireRequest {
  id: string;
  vehicle_id: string;
  /** Позиції коліс, напр. ["2LO", "2LI"]. */
  positions: string[];
  brand: string | null;
  size: string | null;
  year: number | null;
  /** true — нові шини, пробіг 0. */
  is_new: boolean;
  /** Скільки вже пройшли, якщо не нові. */
  km_before: number | null;
  tread_mm: number | null;
  /** Куди старі: на склад, у ремонт, списати. */
  old_to: "stock" | "repair" | "scrapped";
  odometer_km: number | null;
  date: string;
  note: string | null;
  photo_path: string | null;
  driver_id: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

export interface Tire {
  id: string;
  /** Машина, на якій стоїть; null — на складі чи списана. */
  vehicle_id: string | null;
  /** Позиція на схемі, напр. "2LO". */
  position: string | null;
  brand: string | null;
  size: string | null;
  /** DOT чи серійний номер. */
  serial: string | null;
  status: TireStatus;
  installed_on: string | null;
  /** Одометр машини в момент встановлення. */
  installed_km: number | null;
  /** Скільки шина пройшла до цього (на інших машинах чи позиціях). */
  km_before: number | null;
  tread_mm: number | null;
  notes: string | null;
  /** Що це: шина, диск чи шина на диску. Без значення — шина. */
  kind?: "tire" | "rim" | "wheel" | null;
  /** Рік виробництва. */
  year?: number | null;
  price?: number | null;
  supplier?: string | null;
  /** Коли потрапила на склад. */
  added_on?: string | null;
  /** Витрата на машину, створена при першому встановленні (щоб не записати ціну двічі). */
  expense_id?: string | null;
  /** Рахунок із «Вхідних», з якого прийшла на склад. */
  inbox_id?: string | null;
}

/** Запчастина на складі: фари, патрубки, фільтри, болти… Кількість зменшується, коли видаєте на машину. */
export interface Part {
  id: string;
  /** Що це: «Фільтр», «Фара», «Патрубок». */
  name: string;
  /** Який: «паливний», «ліва LED», «інтеркулера». */
  spec?: string | null;
  /** Фірма: MANN, Hella… */
  brand?: string | null;
  /** Група для фільтра: «Світло», «Патрубки», «Фільтри»… */
  category: string | null;
  qty: number;
  /** шт, л, компл. */
  unit: string | null;
  /** Ціна за одиницю. */
  price: number | null;
  supplier: string | null;
  notes: string | null;
  added_on: string;
  inbox_id?: string | null;
  /** Обов'язковий мінімум на складі: менше — показуємо «закінчується» і шлемо сповіщення. */
  min_qty?: number | null;
  /** Попередні покупки: щоб порівняти ціну. */
  price_history?: PricePoint[] | null;
}

/** Одна покупка запчастини: коли, по чому, скільки, у кого. */
export interface PricePoint {
  date: string;
  price: number;
  qty: number;
  supplier?: string | null;
}

export interface TireEvent {
  id: string;
  tire_id: string | null;
  vehicle_id: string;
  position: string;
  date: string;
  kind: "install" | "remove" | "puncture" | "damage" | "repair" | "rotate" | "tread" | "scrap";
  odometer_km: number | null;
  note: string | null;
  photo_path: string | null;
  by: string | null;
  source: "admin" | "driver" | "telegram";
  created_at: string;
}

// ---------- Європа: рейси з CMR ----------

export type TripStatus = "planned" | "on_way" | "delivered" | "invoiced" | "paid";

/** Міжнародний рейс: CMR, маршрут, фрахт, дозвіл. */
export interface Trip {
  id: string;
  direction_id: DirectionId;
  vehicle_id: string | null;
  trailer_id: string | null;
  driver_ids: string[];
  client: string | null;
  cmr_number: string | null;
  cmr_path: string | null;
  load_place: string | null;
  unload_place: string | null;
  /** Країни по дорозі, напр. ["UA", "PL", "DE"]. */
  countries: string[];
  load_date: string | null;
  unload_date: string | null;
  km: number | null;
  freight: number | null;
  currency: string;
  /** Дозвіл CEMT чи разовий, яким їхали. */
  permit: string | null;
  invoice_number: string | null;
  status: TripStatus;
  notes: string | null;
}

// ---------- проблеми з машинами ----------

/** Де проблема: фура, причіп або «не знаю» — тоді вся зчепка. */
export type ProblemScope = "truck" | "trailer" | "set";

/** Поломка чи інша проблема. Поки вона відкрита, машина в списку червона. */
export interface VehicleProblem {
  id: string;
  scope: ProblemScope;
  /** Фура (для «trailer» — фура, на якій був причіп, якщо відома). */
  vehicle_id: string | null;
  trailer_id: string | null;
  driver_id: string | null;
  text: string;
  photos: string[];
  /** true — водій може їхати далі, false — стоїть. */
  can_drive: boolean | null;
  status: "open" | "resolved";
  source: "driver" | "admin" | "telegram" | "check";
  created_by: string | null;
  created_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution: string | null;
}

/** Км водія за період зі скріну програми. Затверджене замінює км з актів у розрахунку. */
export interface KmReport {
  id: string;
  driver_id: string;
  vehicle_id: string | null;
  month: string;
  km: number;
  screenshot_path: string | null;
  note: string | null;
  /** Період, за який км: з … по … */
  period_from?: string | null;
  period_to?: string | null;
  /** Як видати зарплату: готівкою чи на карту. */
  pay_method?: "cash" | "card" | null;
  card_number?: string | null;
  card_holder?: string | null;
  /** Скільки Нова пошта виплатила водію сама за цей період (шаблон «З бронюванням від НП»). */
  np_paid?: number | null;
  /** Скрін виплати від пошти. */
  np_screenshot_path?: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
}

// ---------- Telegram-бот ----------

/** Хто прив'язаний до бота: адмін (за кодом) чи водій (за номером телефону). */
export interface TgLink {
  id: string;
  /** Кабінет: адміну партнера приходить лише його. */
  org_id?: string;
  role: "admin" | "driver";
  /** Одноразовий код для адміна, поки не прив'язався. */
  code: string | null;
  chat_id: string | null;
  tg_user_id: string | null;
  tg_username: string | null;
  driver_id: string | null;
  name: string;
  email: string | null;
  active: boolean;
  created_at: string;
  linked_at: string | null;
}

/** Де людина зараз у розмові з ботом (крок і вже введене). id — chat_id. */
export interface TgSession {
  id: string;
  state: Record<string, unknown> | null;
  updated_at: string;
}

/** Повідомлення з кнопками, надіслані адмінам: коли хтось вирішив — кнопки зникають у всіх. */
export interface TgNotice {
  id: string;
  /** Що вирішується: «ledger:<id>», «km:<id>», «problem:<id>»… */
  key: string;
  chat_id: string;
  message_id: number;
  photo: boolean;
  text: string;
  created_at: string;
}
