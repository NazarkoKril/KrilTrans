"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayKyiv } from "./domain";
import { requireUser, saveDirection } from "./session";
import { createSupabaseServerClient, getStore, supabaseConfigured } from "./store";
import type {
  DirectionFilter,
  DirectionId,
  DriverStatus,
  EventKind,
  ExpenseCategory,
  VehicleStatus,
} from "./types";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};
const num = (f: FormData, k: string) => {
  const v = str(f, k);
  if (v === null) return null;
  const n = Number(v.replace(",", ".").replace(/\s/g, ""));
  return Number.isFinite(n) ? n : null;
};
const req = (f: FormData, k: string) => {
  const v = str(f, k);
  if (v === null) throw new Error(`Поле «${k}» обов'язкове`);
  return v;
};

function done(path?: string) {
  revalidatePath("/", "layout");
  if (path) redirect(path);
}

// ---------- вхід ----------

export async function login(_: unknown, form: FormData): Promise<{ error?: string }> {
  if (!supabaseConfigured()) redirect("/");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: req(form, "email"),
    password: req(form, "password"),
  });
  if (error) return { error: "Невірна пошта або пароль" };
  redirect("/");
}

export async function logout() {
  if (supabaseConfigured()) await (await createSupabaseServerClient()).auth.signOut();
  redirect("/login");
}

// ---------- напрямок ----------

export async function setDirection(form: FormData) {
  const v = str(form, "direction");
  await saveDirection(v === "np" || v === "eu" ? v : ("all" as DirectionFilter));
  revalidatePath("/", "layout");
}

// ---------- фури ----------

export async function createVehicle(form: FormData) {
  await requireUser();
  const store = await getStore();
  const v = await store.insert("vehicles", {
    plate: req(form, "plate").toUpperCase(),
    short_code: str(form, "short_code"),
    kind: (str(form, "kind") ?? "truck") as "truck" | "trailer",
    make: str(form, "make"),
    model: str(form, "model"),
    year: num(form, "year"),
    vin: str(form, "vin"),
    direction_id: req(form, "direction_id") as DirectionId,
    status: "waiting",
    current_driver_id: str(form, "current_driver_id"),
    odometer_km: num(form, "odometer_km"),
    next_service_km: num(form, "next_service_km"),
    notes: str(form, "notes"),
  });
  done(`/fleet/${v.id}`);
}

export async function updateVehicle(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const [current] = (await store.all("vehicles")).filter((v) => v.id === id);
  if (!current) throw new Error("Машину не знайдено");

  const direction = (str(form, "direction_id") ?? current.direction_id) as DirectionId;
  if (direction !== current.direction_id) {
    // Історія залишається у старому напрямку, нові записи підуть у новий.
    await store.insert("vehicle_direction_history", {
      vehicle_id: id,
      direction_id: current.direction_id,
      from_date: null,
      to_date: todayKyiv(),
    });
  }
  await store.update("vehicles", id, {
    status: (str(form, "status") ?? current.status) as VehicleStatus,
    current_driver_id: form.has("current_driver_id")
      ? str(form, "current_driver_id")
      : current.current_driver_id,
    direction_id: direction,
    odometer_km: num(form, "odometer_km") ?? current.odometer_km,
    next_service_km: num(form, "next_service_km") ?? current.next_service_km,
  });
  done();
}

// ---------- водії ----------

export async function createDriver(form: FormData) {
  await requireUser();
  const store = await getStore();
  const d = await store.insert("drivers", {
    full_name: req(form, "full_name"),
    phone: str(form, "phone"),
    telegram_chat_id: str(form, "telegram_chat_id"),
    direction_id: (str(form, "direction_id") as DirectionId | null) ?? null,
    status: "working",
    pay_note: str(form, "pay_note"),
    notes: str(form, "notes"),
  });
  done(`/drivers/${d.id}`);
}

export async function updateDriverStatus(form: FormData) {
  await requireUser();
  const store = await getStore();
  await store.update("drivers", req(form, "id"), { status: req(form, "status") as DriverStatus });
  done();
}

// ---------- документи ----------

async function saveFile(form: FormData, prefix: string) {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return null;
  const store = await getStore();
  const safe = file.name.replace(/[^\w.\-]+/g, "_");
  return store.uploadFile(`${prefix}/${Date.now()}-${safe}`, file);
}

export async function createDocument(form: FormData) {
  await requireUser();
  const store = await getStore();
  const owner = req(form, "owner") as string; // "vehicle:<id>" або "driver:<id>"
  const [ownerType, ownerId] = owner.split(":");
  const docType = str(form, "doc_type_custom") ?? req(form, "doc_type");
  await store.insert("documents", {
    owner_type: ownerType as "vehicle" | "driver",
    vehicle_id: ownerType === "vehicle" ? ownerId : null,
    driver_id: ownerType === "driver" ? ownerId : null,
    doc_type: docType,
    number: str(form, "number"),
    issued_on: str(form, "issued_on"),
    expires_on: str(form, "expires_on"),
    file_path: await saveFile(form, owner.replace(":", "/")),
    notes: str(form, "notes"),
    archived_at: null,
  });
  done(str(form, "back") ?? "/documents");
}

/** Заміна документа: старий іде в архів, новий стає актуальним. */
export async function replaceDocument(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const [old] = (await store.all("documents")).filter((d) => d.id === id);
  if (!old) throw new Error("Документ не знайдено");
  const prefix = old.vehicle_id ? `vehicle/${old.vehicle_id}` : `driver/${old.driver_id}`;
  const fresh = await store.insert("documents", {
    owner_type: old.owner_type,
    vehicle_id: old.vehicle_id,
    driver_id: old.driver_id,
    doc_type: old.doc_type,
    number: str(form, "number") ?? old.number,
    issued_on: str(form, "issued_on"),
    expires_on: str(form, "expires_on"),
    file_path: (await saveFile(form, prefix)) ?? null,
    notes: str(form, "notes"),
    archived_at: null,
  });
  await store.update("documents", id, {
    archived_at: new Date().toISOString(),
    replaced_by: fresh.id,
  });
  done(str(form, "back") ?? "/documents");
}

// ---------- витрати й пробіг ----------

export async function createExpense(form: FormData) {
  await requireUser();
  const store = await getStore();
  const vehicleId = str(form, "vehicle_id");
  const vehicle = vehicleId
    ? (await store.all("vehicles")).find((v) => v.id === vehicleId)
    : undefined;
  const direction = (vehicle?.direction_id ?? req(form, "direction_id")) as DirectionId;
  const directions = await store.all("directions");
  await store.insert("expenses", {
    direction_id: direction,
    vehicle_id: vehicleId,
    driver_id: str(form, "driver_id") ?? vehicle?.current_driver_id ?? null,
    category: req(form, "category") as ExpenseCategory,
    amount: num(form, "amount") ?? 0,
    currency: directions.find((d) => d.id === direction)?.currency ?? "UAH",
    spent_on: str(form, "spent_on") ?? todayKyiv(),
    description: str(form, "description"),
    deduct_from_driver: form.get("deduct_from_driver") === "on",
  });
  done(str(form, "back") ?? "/expenses");
}

export async function createMileage(form: FormData) {
  await requireUser();
  const store = await getStore();
  const vehicleId = req(form, "vehicle_id");
  const vehicle = (await store.all("vehicles")).find((v) => v.id === vehicleId);
  if (!vehicle) throw new Error("Машину не знайдено");
  const km = num(form, "km") ?? 0;
  await store.insert("mileage", {
    direction_id: vehicle.direction_id,
    vehicle_id: vehicleId,
    driver_id: vehicle.current_driver_id,
    on_date: str(form, "on_date") ?? todayKyiv(),
    km,
    note: str(form, "note"),
  });
  if (vehicle.odometer_km != null) {
    await store.update("vehicles", vehicleId, { odometer_km: vehicle.odometer_km + km });
  }
  done(str(form, "back") ?? "/expenses");
}

export async function setKmRate(form: FormData) {
  await requireUser();
  const store = await getStore();
  const direction = req(form, "direction_id") as DirectionId;
  const directions = await store.all("directions");
  await store.insert("km_rates", {
    direction_id: direction,
    vehicle_id: str(form, "vehicle_id"),
    rate_per_km: num(form, "rate_per_km") ?? 0,
    currency: directions.find((d) => d.id === direction)?.currency ?? "UAH",
    valid_from: str(form, "valid_from") ?? todayKyiv(),
  });
  done();
}

// ---------- календар ----------

export async function createEvent(form: FormData) {
  await requireUser();
  const store = await getStore();
  await store.insert("calendar_events", {
    kind: req(form, "kind") as EventKind,
    title: req(form, "title"),
    vehicle_id: str(form, "vehicle_id"),
    driver_id: str(form, "driver_id"),
    starts_on: req(form, "starts_on"),
    ends_on: str(form, "ends_on"),
    original_starts_on: null,
    done: false,
    notes: str(form, "notes"),
  });
  done(str(form, "back") ?? "/calendar");
}

/** Перенесення: зберігаємо, на коли було заплановано спочатку. */
export async function rescheduleEvent(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const event = (await store.all("calendar_events")).find((e) => e.id === id);
  if (!event) throw new Error("Подію не знайдено");
  const newStart = req(form, "starts_on");
  const shift = event.ends_on
    ? Math.round((Date.parse(event.ends_on) - Date.parse(event.starts_on)) / 86_400_000)
    : null;
  const newEnd =
    shift === null
      ? null
      : new Date(Date.parse(newStart) + shift * 86_400_000).toISOString().slice(0, 10);
  await store.update("calendar_events", id, {
    starts_on: newStart,
    ends_on: newEnd,
    original_starts_on: event.original_starts_on ?? event.starts_on,
  });
  done();
}

export async function toggleEventDone(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const event = (await store.all("calendar_events")).find((e) => e.id === id);
  if (event) await store.update("calendar_events", id, { done: !event.done });
  done();
}
