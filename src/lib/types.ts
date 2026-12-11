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

export interface Vehicle {
  id: string;
  plate: string;
  short_code: string | null;
  kind: VehicleKind;
  make: string | null;
  model: string | null;
  year: number | null;
  vin: string | null;
  direction_id: DirectionId;
  status: VehicleStatus;
  current_driver_id: string | null;
  odometer_km: number | null;
  next_service_km: number | null;
  notes: string | null;
}

export interface Driver {
  id: string;
  full_name: string;
  phone: string | null;
  telegram_chat_id: string | null;
  direction_id: DirectionId | null;
  status: DriverStatus;
  pay_note: string | null;
  notes: string | null;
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
}

export interface KmRate {
  id: string;
  direction_id: DirectionId;
  vehicle_id: string | null;
  rate_per_km: number;
  currency: string;
  valid_from: string;
}

export interface Mileage {
  id: string;
  direction_id: DirectionId;
  vehicle_id: string;
  driver_id: string | null;
  on_date: string;
  km: number;
  note: string | null;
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
}
