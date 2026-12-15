"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { creditAct, importAct } from "./act-import";
import { applySplit, bookItems, processMail } from "./mail-import";
import { inboxStatus, splitItem, type SplitRow } from "./inbox";
import { crewOf, formatDate, todayKyiv, vehicleName } from "./domain";
import { DRIVER_STATUS, HANDOVER_CHECKS, VEHICLE_STATUS } from "./labels";
import { requireUser, saveDirection } from "./session";
import { createSupabaseServerClient, getStore, supabaseConfigured } from "./store";
import type {
  ChangeLog,
  Coupling,
  DirectionFilter,
  DirectionId,
  DriverStatus,
  EventKind,
  ExpenseCategory,
  InboxItem,
  InboxMail,
  MediaItem,
  Vehicle,
  VehicleKind,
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

// ---------- тема ----------

export async function setTheme(form: FormData) {
  const v = str(form, "theme");
  const { cookies } = await import("next/headers");
  (await cookies()).set("kt_theme", v === "dark" || v === "light" ? v : "system", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}

// ---------- напрямок ----------

export async function setDirection(form: FormData) {
  const v = str(form, "direction");
  await saveDirection(v === "np" || v === "eu" ? v : ("all" as DirectionFilter));
  revalidatePath("/", "layout");
}

// ---------- історія змін ----------

async function log(
  entity: ChangeLog["entity"],
  entityId: string,
  field: string,
  oldValue: string | null,
  newValue: string | null,
) {
  if ((oldValue ?? "") === (newValue ?? "")) return;
  const user = await requireUser();
  await (await getStore()).insert("change_log", {
    entity,
    entity_id: entityId,
    field,
    old_value: oldValue,
    new_value: newValue,
    changed_by: user.email,
    at: new Date().toISOString(),
  });
}

// ---------- фури й причепи ----------

const bool = (f: FormData, k: string) => {
  const v = str(f, k);
  return v === null ? null : v === "yes";
};

function vehicleFields(form: FormData): Partial<Vehicle> {
  const kind = (str(form, "kind") ?? "truck") as VehicleKind;
  const base: Partial<Vehicle> = {
    plate: req(form, "plate").toUpperCase(),
    alias: str(form, "alias"),
    kind,
    make: str(form, "make"),
    model: str(form, "model"),
    year: num(form, "year"),
    vin: str(form, "vin"),
    color: str(form, "color"),
    notes: str(form, "notes"),
  };
  if (kind === "truck") {
    return {
      ...base,
      power_hp: num(form, "power_hp"),
      adblue: bool(form, "adblue"),
      tank1_l: num(form, "tank1_l"),
      tank2_l: num(form, "tank2_l"),
      gps_source: str(form, "gps_source"),
    };
  }
  return { ...base, axles: num(form, "axles"), coupling: str(form, "coupling") as Coupling | null };
}

async function savePhoto(form: FormData, vehicleId: string) {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return null;
  const safe = file.name.replace(/[^\w.\-]+/g, "_");
  return (await getStore()).uploadFile(`vehicle/${vehicleId}/photo-${Date.now()}-${safe}`, file);
}

export async function createVehicle(form: FormData) {
  await requireUser();
  const store = await getStore();
  const fields = vehicleFields(form);
  const v = await store.insert("vehicles", {
    ...fields,
    direction_id: req(form, "direction_id") as DirectionId,
    status: "waiting",
    current_driver_id: null,
    second_driver_id: null,
    trailer_id: null,
    odometer_km: num(form, "odometer_km"),
    next_service_km: num(form, "next_service_km"),
    photo_path: null,
  });
  const photo = await savePhoto(form, v.id);
  if (photo) await store.update("vehicles", v.id, { photo_path: photo });
  done(`/fleet/${v.id}`);
}

/** Редагування даних (марка, потужність, баки, осі...) і фото. */
export async function updateVehicleData(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const current = (await store.all("vehicles")).find((v) => v.id === id);
  if (!current) throw new Error("Не знайдено");
  const fields = vehicleFields(form);
  delete fields.kind;
  const changed = Object.entries(fields)
    .filter(([k, v]) => (current[k as keyof Vehicle] ?? null) !== (v ?? null))
    .map(([k]) => k);
  const photo = await savePhoto(form, id);
  await store.update("vehicles", id, { ...fields, ...(photo ? { photo_path: photo } : {}) });
  if (changed.length) await log("vehicle", id, "data", null, `змінено: ${changed.join(", ")}`);
  if (photo) await log("vehicle", id, "photo", null, "нове фото");
  done();
}

/**
 * Екіпаж і стан фури: статус, до двох водіїв, причіп, напрямок, пробіг.
 * Кожна зміна пишеться в історію. Якщо причіп стоїть на іншій фурі,
 * він переставляється сюди (а з тієї фури знімається).
 */
export async function updateCrew(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const all = await store.all("vehicles");
  const drivers = await store.all("drivers");
  const v = all.find((x) => x.id === id);
  if (!v) throw new Error("Машину не знайдено");
  const byId = new Map(all.map((x) => [x.id, x]));
  const driverName = (d: string | null) => (d ? drivers.find((x) => x.id === d)?.full_name ?? d : null);
  const vName = (x: string | null) => (x ? vehicleName(byId.get(x)) : null);

  const d1 = form.has("current_driver_id") ? str(form, "current_driver_id") : v.current_driver_id;
  let d2 = form.has("second_driver_id") ? str(form, "second_driver_id") : v.second_driver_id;
  if (d2 && d2 === d1) d2 = null;
  const trailer = form.has("trailer_id") ? str(form, "trailer_id") : v.trailer_id;
  const direction = (str(form, "direction_id") ?? v.direction_id) as DirectionId;
  const status = (str(form, "status") ?? v.status) as VehicleStatus;
  const odometer = num(form, "odometer_km") ?? v.odometer_km;
  const nextService = num(form, "next_service_km") ?? v.next_service_km;

  // Водій може бути лише на одній фурі: знімаємо його з інших.
  for (const other of all.filter((x) => x.kind === "truck" && x.id !== id)) {
    for (const slot of ["current_driver_id", "second_driver_id"] as const) {
      const dId = other[slot];
      if (dId && (dId === d1 || dId === d2)) {
        await store.update("vehicles", other.id, { [slot]: null });
        await log("vehicle", other.id, slot, driverName(dId), `переведено на ${vName(id)}`);
      }
    }
  }
  if (trailer && trailer !== v.trailer_id) {
    const holder = all.find((x) => x.trailer_id === trailer && x.id !== id);
    if (holder) {
      await store.update("vehicles", holder.id, { trailer_id: null });
      await log("vehicle", holder.id, "trailer_id", vName(trailer), `переставлено на ${vName(id)}`);
    }
  }
  if (direction !== v.direction_id) {
    await store.insert("vehicle_direction_history", {
      vehicle_id: id,
      direction_id: v.direction_id,
      from_date: null,
      to_date: todayKyiv(),
    });
  }

  await store.update("vehicles", id, {
    status,
    current_driver_id: d1,
    second_driver_id: d2,
    trailer_id: trailer,
    direction_id: direction,
    odometer_km: odometer,
    next_service_km: nextService,
  });

  const directions = await store.all("directions");
  const dirName = (x: string) => directions.find((d) => d.id === x)?.name ?? x;
  await log("vehicle", id, "status", VEHICLE_STATUS[v.status].label, VEHICLE_STATUS[status].label);
  await log("vehicle", id, "current_driver_id", driverName(v.current_driver_id), driverName(d1));
  await log("vehicle", id, "second_driver_id", driverName(v.second_driver_id), driverName(d2));
  await log("vehicle", id, "trailer_id", vName(v.trailer_id), vName(trailer));
  if (trailer !== v.trailer_id) {
    if (v.trailer_id) await log("vehicle", v.trailer_id, "trailer_id", vName(id), null);
    if (trailer) await log("vehicle", trailer, "trailer_id", null, vName(id));
  }
  await log("vehicle", id, "direction_id", dirName(v.direction_id), dirName(direction));
  await log("vehicle", id, "odometer_km", v.odometer_km?.toString() ?? null, odometer?.toString() ?? null);
  await log("vehicle", id, "next_service_km", v.next_service_km?.toString() ?? null, nextService?.toString() ?? null);
  done();
}

/** Передача машини: новий екіпаж, пробіг, чек-лист, фото й відео пошкоджень. */
export async function createHandover(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "vehicle_id");
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v) throw new Error("Машину не знайдено");
  const to = [str(form, "to_driver_1"), str(form, "to_driver_2")].filter((x): x is string => Boolean(x));

  const media: MediaItem[] = [];
  for (const file of form.getAll("media")) {
    if (!(file instanceof File) || file.size === 0) continue;
    const safe = file.name.replace(/[^\w.\-]+/g, "_");
    const path = await store.uploadFile(`vehicle/${id}/handover-${Date.now()}-${safe}`, file);
    if (path) media.push({ path, kind: file.type.startsWith("video") ? "video" : "photo" });
  }
  const checklist = Object.fromEntries(
    Object.keys(HANDOVER_CHECKS).map((k) => [k, form.get(`check_${k}`) === "on"]),
  );

  await store.insert("handovers", {
    vehicle_id: id,
    trailer_id: v.trailer_id,
    handed_on: str(form, "handed_on") ?? todayKyiv(),
    from_driver_ids: crewOf(v),
    to_driver_ids: to,
    odometer_km: num(form, "odometer_km"),
    checklist,
    notes: str(form, "notes"),
    media,
  });
  await log("vehicle", id, "handover", null, `${to.length} водій(ї), ${media.length} файлів`);

  // Новий екіпаж і пробіг записуємо одразу у фуру.
  const crew = new FormData();
  crew.set("id", id);
  crew.set("current_driver_id", to[0] ?? "");
  crew.set("second_driver_id", to[1] ?? "");
  const odo = str(form, "odometer_km");
  if (odo) crew.set("odometer_km", odo);
  await updateCrew(crew);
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
  const id = req(form, "id");
  const status = req(form, "status") as DriverStatus;
  const before = (await store.all("drivers")).find((d) => d.id === id);
  await store.update("drivers", id, { status });
  if (before) await log("driver", id, "status", DRIVER_STATUS[before.status].label, DRIVER_STATUS[status].label);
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

async function saveReceipt(form: FormData, key = "receipt") {
  const files = form.getAll(key).filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return null;
  const f = files[0];
  const safe = f.name.replace(/[^\w.\-]+/g, "_");
  return (await getStore()).uploadFile(`receipts/${crypto.randomUUID()}-${safe}`, f);
}

export async function createExpense(form: FormData) {
  await requireUser();
  const store = await getStore();
  const vehicleId = str(form, "vehicle_id");
  const vehicle = vehicleId
    ? (await store.all("vehicles")).find((v) => v.id === vehicleId)
    : undefined;
  const direction = (vehicle?.direction_id ?? str(form, "direction_id") ?? "np") as DirectionId;
  const directions = await store.all("directions");
  const receipt = await saveReceipt(form);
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
    source: "manual",
    receipt_path: receipt,
    no_document: !receipt,
    wallet: str(form, "wallet"),
    supplier: str(form, "supplier"),
    unpaid: form.get("unpaid") === "on",
  });
  done(str(form, "back") ?? "/expenses");
}

/** Рахунок оплачено (або повернути «в борг»). */
export async function setExpensePaid(form: FormData) {
  await requireUser();
  const ids = form.getAll("id").filter((x): x is string => typeof x === "string");
  const unpaid = str(form, "unpaid") === "yes";
  const wallet = str(form, "wallet");
  const store = await getStore();
  for (const id of ids) await store.update("expenses", id, { unpaid, ...(wallet ? { wallet } : {}) });
  done(str(form, "back") ?? "/expenses#debts");
}

/** Додати фото чека до вже записаної витрати. */
export async function attachReceipt(form: FormData) {
  await requireUser();
  const id = req(form, "id");
  const path = await saveReceipt(form);
  if (path) await (await getStore()).update("expenses", id, { receipt_path: path, no_document: false });
  else throw new Error("Файл не збережено");
  done(str(form, "back") ?? "/expenses");
}

/** Дублі: «це різні чеки» або прибрати зайвий запис. */
export async function resolveDuplicate(form: FormData) {
  await requireUser();
  const store = await getStore();
  const ids = form.getAll("id").filter((x): x is string => typeof x === "string");
  const remove = str(form, "remove");
  if (remove) {
    const e = (await store.all("expenses")).find((x) => x.id === remove);
    await store.remove("expenses", remove);
    if (e?.vehicle_id) await log("vehicle", e.vehicle_id, "expense", `${e.amount} ${e.currency} ${e.description ?? ""}`.trim(), "видалено як дубль");
  } else {
    for (const id of ids) await store.update("expenses", id, { dup_ok: true });
  }
  done(str(form, "back") ?? "/alerts#dup");
}

/** Пробіг з одометра (швидке внесення з телефона). */
export async function setOdometer(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "vehicle_id");
  const km = num(form, "odometer_km");
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v || km === null) throw new Error("Вкажіть фуру і пробіг");
  if (v.odometer_km && km < v.odometer_km - 50) throw new Error(`Пробіг менший за попередній (${v.odometer_km.toLocaleString("uk-UA")} км)`);
  await store.update("vehicles", id, { odometer_km: Math.round(km) });
  await log("vehicle", id, "odometer_km", v.odometer_km?.toString() ?? null, Math.round(km).toString());
  const photo = await saveReceipt(form, "photo");
  if (photo) await store.update("vehicles", id, { photos: [...(v.photos ?? []), photo] });
  done(str(form, "back") ?? `/fleet/${id}`);
}

// ---------- фото машини ----------

export async function addVehiclePhotos(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "vehicle_id");
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v) throw new Error("Машину не знайдено");
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const paths: string[] = [];
  for (const f of files) {
    const safe = f.name.replace(/[^\w.\-]+/g, "_");
    const p = await store.uploadFile(`vehicle/${id}/photo-${Date.now()}-${paths.length}-${safe}`, f);
    if (p) paths.push(p);
  }
  if (paths.length) {
    const photos = [...(v.photos ?? (v.photo_path ? [v.photo_path] : [])), ...paths];
    await store.update("vehicles", id, { photos, photo_path: v.photo_path ?? paths[0] });
    await log("vehicle", id, "photo", null, `додано фото: ${paths.length}`);
  }
  done(str(form, "back") ?? `/fleet/${id}`);
}

export async function setMainPhoto(form: FormData) {
  await requireUser();
  const id = req(form, "vehicle_id");
  const path = req(form, "path");
  const store = await getStore();
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v) throw new Error("Машину не знайдено");
  if (str(form, "remove") === "yes") {
    const photos = (v.photos ?? []).filter((p) => p !== path);
    await store.update("vehicles", id, { photos, photo_path: v.photo_path === path ? photos[0] ?? null : v.photo_path });
    await log("vehicle", id, "photo", null, "фото прибрано");
  } else {
    const photos = v.photos?.includes(path) ? v.photos : [...(v.photos ?? []), path];
    await store.update("vehicles", id, { photo_path: path, photos });
    await log("vehicle", id, "photo", null, "нове головне фото");
  }
  done(str(form, "back") ?? `/fleet/${id}`);
}

// ---------- файл у «Вхідні» вручну ----------

/**
 * Адмін завантажує рахунок чи чек (PDF, фото, Excel). Далі все як з пошти:
 * ШІ читає позиції, а якщо ШІ не підключено — один рядок на вказану машину.
 */
export async function uploadToInbox(form: FormData) {
  const user = await requireUser();
  const store = await getStore();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) throw new Error("Виберіть файл");
  const attachments = await Promise.all(
    files.map(async (f) => ({ fileName: f.name, mimeType: f.type, contentBase64: Buffer.from(await f.arrayBuffer()).toString("base64") })),
  );
  const res = await processMail(store, {
    messageId: `upload-${crypto.randomUUID()}`,
    from: user.email ?? "завантажено вручну",
    subject: str(form, "note") ?? files.map((f) => f.name).join(", "),
    body: str(form, "note"),
    attachments,
  });
  if (res.status === "skipped") return done("/inbox");
  const mail = res.mail;
  const vehicleId = str(form, "vehicle_id");
  const amount = num(form, "amount");
  const category = (str(form, "category") ?? "parts") as ExpenseCategory;
  let items = mail.items;
  if (items.length === 0 && (vehicleId || amount)) {
    const v = vehicleId ? (await store.all("vehicles")).find((x) => x.id === vehicleId) : null;
    items = [{
      plate: v?.plate ?? null,
      vehicle_id: v?.id ?? null,
      description: str(form, "note") ?? files[0].name,
      category,
      amount,
      currency: "UAH",
      spent_on: str(form, "spent_on") ?? todayKyiv(),
      expense_id: null,
    }];
    items = await bookItems(store, mail, items);
  } else if (vehicleId) {
    // ШІ прочитав позиції без номера, а адмін вказав машину — ставимо її туди, де номера немає.
    const v = (await store.all("vehicles")).find((x) => x.id === vehicleId);
    items = items.map((i) => (i.vehicle_id || !v ? i : { ...i, vehicle_id: v.id, plate: v.plate, category: i.category ?? category }));
    items = await bookItems(store, mail, items);
  }
  const unpaid = form.get("unpaid") === "on";
  for (const it of items) {
    if (it.expense_id) await store.update("expenses", it.expense_id, { source: "upload", unpaid, supplier: mail.supplier ?? null, receipt_path: mail.files[0]?.path ?? null });
  }
  const status = inboxStatus({ kind: mail.kind, items, act_ids: mail.act_ids, note: mail.note });
  await store.update("inbox", mail.id, { items, status });
  done(`/inbox?open=${mail.id}#mail-${mail.id}`);
}

/** Дохід за період: закриті км і сума зі звіту Нової пошти. Пробіг (одометр) не змінює. */
export async function createIncome(form: FormData) {
  await requireUser();
  const store = await getStore();
  const vehicleId = req(form, "vehicle_id");
  const vehicle = (await store.all("vehicles")).find((v) => v.id === vehicleId);
  if (!vehicle) throw new Error("Машину не знайдено");
  const to = str(form, "period_to") ?? todayKyiv();
  await store.insert("income", {
    direction_id: vehicle.direction_id,
    vehicle_id: vehicleId,
    period_from: str(form, "period_from") ?? to,
    period_to: to,
    km: num(form, "km") ?? 0,
    amount: num(form, "amount"),
    source: str(form, "amount") ? "np_report" : "manual",
    note: str(form, "note"),
  });
  done(str(form, "back") ?? "/expenses");
}

/** Нова ставка за км: на всі машини напрямку або на одну. Старі періоди рахуються за старою. */
export async function setKmRate(form: FormData) {
  await requireUser();
  const store = await getStore();
  const direction = req(form, "direction_id") as DirectionId;
  const vehicleId = str(form, "vehicle_id");
  const directions = await store.all("directions");
  const currency = directions.find((d) => d.id === direction)?.currency ?? "UAH";
  const rate = num(form, "rate_per_km") ?? 0;
  const from = str(form, "valid_from") ?? todayKyiv();
  await store.insert("km_rates", {
    direction_id: direction,
    vehicle_id: vehicleId,
    rate_per_km: rate,
    currency,
    valid_from: from,
  });
  const vehicle = vehicleId ? (await store.all("vehicles")).find((v) => v.id === vehicleId) : null;
  await log("rate", direction, "rate", null, `${rate} ${currency}/км для ${vehicle ? vehicleName(vehicle) : "всіх машин"} з ${formatDate(from)}`);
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

// ---------- акти від замовника ----------

/** Завантажити акт вручну (той самий розбір, що й для листів з Gmail). */
export async function uploadAct(form: FormData) {
  await requireUser();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Оберіть файл акту");
  const back = str(form, "back") ?? "/expenses";
  const result = await importAct(await getStore(), { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, { source: "upload" });
  revalidatePath("/", "layout");
  redirect(result.status === "skipped" ? back : `${back}${back.includes("?") ? "&" : "?"}act=${result.act.id}#acts`);
}

/** Підтвердити акт: за потреби вказати фуру, і дохід зарахується. */
export async function confirmAct(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const act = (await store.all("acts")).find((a) => a.id === id);
  if (!act) throw new Error("Акт не знайдено");
  const vehicleId = str(form, "vehicle_id") ?? act.vehicle_id;
  const vehicle = (await store.all("vehicles")).find((v) => v.id === vehicleId);
  if (!vehicle) throw new Error("Вкажіть фуру для акту");
  const patch = { vehicle_id: vehicle.id, direction_id: vehicle.direction_id, status: "confirmed" as const };
  await store.update("acts", id, patch);
  await creditAct(store, { ...act, ...patch });
  await log("act", id, "status", "на перевірці", `зараховано на ${vehicleName(vehicle)}`);
  done(str(form, "back") ?? "/expenses");
}

/** Відхилити акт (дубль, помилка в листі). Зарахований дохід з нього не створюється. */
export async function rejectAct(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  await store.update("acts", id, { status: "rejected" });
  await log("act", id, "status", "на перевірці", "відхилено");
  done(str(form, "back") ?? "/expenses");
}

// ---------- вхідні листи ----------

async function inboxStatusAfter(store: Awaited<ReturnType<typeof getStore>>, id: string, items: InboxItem[]) {
  const status = items.length > 0 && items.every((i) => i.expense_id) ? "done" : "review";
  await store.update("inbox", id, { items, status });
}

/**
 * Рознести рядок листа на машину: index — номер рядка від ШІ,
 * або без index — новий рядок, вписаний вручну (коли ШІ не впорався).
 */
export async function assignInboxItem(form: FormData) {
  await requireUser();
  const store = await getStore();
  const id = req(form, "id");
  const mail = (await store.all("inbox")).find((m) => m.id === id);
  if (!mail) throw new Error("Лист не знайдено");
  const vehicle = (await store.all("vehicles")).find((v) => v.id === req(form, "vehicle_id"));
  if (!vehicle) throw new Error("Оберіть машину");
  const amount = num(form, "amount");
  if (!amount || amount <= 0) throw new Error("Вкажіть суму");
  const index = form.has("index") ? Number(str(form, "index")) : -1;
  const base = index >= 0 ? mail.items[index] : undefined;
  const item: InboxItem = {
    plate: base?.plate ?? null,
    vehicle_id: vehicle.id,
    description: str(form, "description") ?? base?.description ?? mail.subject ?? "З пошти",
    category: (str(form, "category") ?? base?.category ?? "repair") as InboxItem["category"],
    amount,
    currency: base?.currency ?? "UAH",
    spent_on: str(form, "spent_on") ?? base?.spent_on ?? todayKyiv(),
    expense_id: null,
  };
  const items = index >= 0 ? mail.items.map((x, i) => (i === index ? item : x)) : [...mail.items, item];
  const at = index >= 0 ? index : items.length - 1;
  const booked = await bookItems(store, mail, items, at);
  await inboxStatusAfter(store, id, booked);
  await log("vehicle", vehicle.id, "expense", null, `з пошти: ${item.description} — ${amount} ${item.currency}`);
  done(str(form, "back") ?? "/inbox");
}

/** Лист не про витрати — сховати з «Вхідних». */
export async function ignoreInbox(form: FormData) {
  await requireUser();
  await (await getStore()).update("inbox", req(form, "id"), { status: "ignored" });
  done(str(form, "back") ?? "/inbox");
}

function splitRows(form: FormData, count: number): SplitRow[] {
  return Array.from({ length: count }, (_, i) => ({
    vehicle_id: str(form, `vehicle_${i}`),
    amount: num(form, `amount_${i}`),
    category: (str(form, `category_${i}`) ?? "parts") as SplitRow["category"],
    description: str(form, `description_${i}`) ?? "Позиція з рахунку",
  }));
}

async function saveSplit(id: string, rows: (mail: InboxMail) => SplitRow[], then?: (items: InboxItem[]) => InboxItem[]) {
  const store = await getStore();
  const mail = (await store.all("inbox")).find((m) => m.id === id);
  if (!mail) throw new Error("Лист не знайдено");
  const { items, moves } = await applySplit(store, mail, rows(mail), todayKyiv());
  const vehicles = await store.all("vehicles");
  const name = (vid: string | null) => (vid ? vehicleName(vehicles.find((v) => v.id === vid)) : null);
  for (const m of moves) {
    if (m.from) await log("vehicle", m.from, "expense", `${m.text}`, m.to ? `перенесено на ${name(m.to)}` : "знято");
    if (m.to) await log("vehicle", m.to, "expense", m.from ? `з ${name(m.from)}` : null, `${m.text}`);
  }
  if (then) {
    const next = then(items);
    await store.update("inbox", id, { items: next, status: next.every((i) => i.expense_id) ? "done" : "review" });
  }
}

/**
 * Таблиця розподілу рахунку: для кожної позиції — машина, сума, категорія.
 * Кнопка «÷» (name="split") ще й ділить позицію на дві частини.
 */
export async function saveInboxSplit(form: FormData) {
  await requireUser();
  const id = req(form, "id");
  const count = Number(req(form, "count"));
  const split = form.get("split");
  const store = await getStore();
  await saveSplit(
    id,
    () => splitRows(form, count),
    typeof split === "string" ? (items) => splitItem(items, Number(split)) : undefined,
  );
  // Друга половина одразу записується на ту ж машину, щоб сума не зникла; далі її можна перенести.
  if (typeof split === "string") {
    const mail = (await store.all("inbox")).find((m) => m.id === id)!;
    await applySplit(store, mail, mail.items.map((i) => ({ vehicle_id: i.vehicle_id, amount: i.amount, category: i.category, description: i.description })), todayKyiv());
  }
  done(`/inbox?open=${id}#mail-${id}`);
}

/** Записати всі позиції листа на одну машину (або перенести все з однієї на іншу). */
export async function assignAllInbox(form: FormData) {
  await requireUser();
  const id = req(form, "id");
  const vehicleId = req(form, "vehicle_id");
  await saveSplit(id, (mail) =>
    mail.items.map((i) => ({ vehicle_id: vehicleId, amount: i.amount, category: i.category, description: i.description })),
  );
  done(`/inbox?open=${id}#mail-${id}`);
}
