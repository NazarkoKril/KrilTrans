"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { creditAct, importAct } from "./act-import";
import { applySplit, bookItems, processMail } from "./mail-import";
import { guessGroup } from "./parts";
import { inboxStatus, itemDone, splitItem, stockQty, type SplitRow } from "./inbox";
import { wheelPositions } from "./tires";
import { BotDone, BotError, botContext } from "./bot/context";
import { closeNotice, deciderName, notifyDriver, postNotice } from "./bot/notify";
import { crewOf, formatDate, personOf, todayKyiv, vehicleName } from "./domain";
import { DRIVER_STATUS, EXPENSE_CATEGORY, HANDOVER_CHECKS, TRAILER_OUT, VEHICLE_STATUS, type TrailerOut } from "./labels";
import { draftPayslip, FIXED_TEXT, isClosed, LEDGER_KIND, monthOf, NP_PAID_TEXT, payTerms, signedAmount, withDefaults } from "./payroll";
import { DEFAULT_REQUIRED, isLow, lowStockText } from "./parts";
import { applyNote, parseUploadNote, PROBLEM_SCOPE, unitsOfDriver } from "./problems";
import { notifyAdmins, tgEscape } from "./telegram";
import { getRole, requireAdmin, requireDriver, requireMain, requireUser, saveDirection, setPreviewDriver } from "./session";
import { baseStore, createSupabaseServerClient, orgStore, getOrgStore, findTruckForDriver, getStore, orgOf, supabaseConfigured } from "./store";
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
  LedgerEntry,
  LedgerKind,
  MediaItem,
  Part,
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
  if (v === null) fail(`Поле «${k}» обов'язкове`);
  return v;
};

/** Зрозуміле повідомлення про помилку замість «щось пішло не так». */
function fail(message: string): never {
  if (botContext()) throw new BotError(message);
  redirect(`/oops?m=${encodeURIComponent(message)}`);
}

function done(path?: string) {
  if (botContext()) {
    try {
      revalidatePath("/", "layout");
    } catch {
      // поза запитом (пісочниця бота) оновлювати нічого
    }
    throw new BotDone();
  }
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
  revalidatePath("/", "layout");
  redirect("/");
}

export async function logout() {
  if (supabaseConfigured()) await (await createSupabaseServerClient()).auth.signOut();
  const { saveOrg } = await import("./session");
  await saveOrg("main");
  revalidatePath("/", "layout");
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
  const me = await requireAdmin();
  const store = await getStore();
  const fields = vehicleFields(form);
  const owner = me.main ? str(form, "owner_id") : null;
  const v = await plateFree(store.insert("vehicles", {
    ...fields,
    ...(owner ? { owner_id: owner, gps_ok: true } : {}),
    direction_id: req(form, "direction_id") as DirectionId,
    status: "waiting",
    current_driver_id: null,
    second_driver_id: null,
    trailer_id: null,
    odometer_km: num(form, "odometer_km"),
    next_service_km: num(form, "next_service_km"),
    photo_path: null,
  }));
  const photo = await savePhoto(form, v.id);
  if (photo) await store.update("vehicles", v.id, { photo_path: photo });
  // Фура партнера, яку ми в себе не показуємо, видна лише в профілі та в його кабінеті.
  const visible = !owner || (await store.all("vehicles")).some((x) => x.id === v.id);
  done(visible ? `/fleet/${v.id}` : "/profile#owners");
}

/** Номер машини один на всю програму: без цього GPS і акти не знали б, чия вона. */
async function plateFree<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (/duplicate|unique/i.test(e instanceof Error ? e.message : "")) fail("Машина з таким номером уже є. Перевірте номер або напишіть адміну KrilTrans.");
    throw e;
  }
}

/** Редагування даних (марка, потужність, баки, осі...) і фото. */
export async function updateVehicleData(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const current = (await store.all("vehicles")).find((v) => v.id === id);
  if (!current) fail("Не знайдено");
  const fields = vehicleFields(form);
  delete fields.kind;
  const changed = Object.entries(fields)
    .filter(([k, v]) => (current[k as keyof Vehicle] ?? null) !== (v ?? null))
    .map(([k]) => k);
  const photo = await savePhoto(form, id);
  await plateFree(store.update("vehicles", id, { ...fields, ...(photo ? { photo_path: photo } : {}) }));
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
  await requireAdmin();
  const store = await crewStore();
  const id = req(form, "id");
  const all = await store.all("vehicles");
  let drivers = await store.all("drivers");
  const v = (await (await getStore()).all("vehicles")).find((x) => x.id === id);
  if (!v) fail("Машину не знайдено");
  const byId = new Map(all.map((x) => [x.id, x]));
  const driverName = (d: string | null) => (d ? drivers.find((x) => x.id === d)?.full_name ?? d : null);
  const vName = (x: string | null) => (x ? vehicleName(byId.get(x)) : null);

  const d1 = form.has("current_driver_id") ? await crewCard(v, str(form, "current_driver_id")) : v.current_driver_id;
  let d2 = form.has("second_driver_id") ? await crewCard(v, str(form, "second_driver_id")) : v.second_driver_id;
  drivers = await store.all("drivers");
  if (d2 && d2 === d1) d2 = null;
  const trailer = form.has("trailer_id") ? str(form, "trailer_id") : v.trailer_id;
  const direction = (str(form, "direction_id") ?? v.direction_id) as DirectionId;
  const status = (str(form, "status") ?? v.status) as VehicleStatus;
  const odometer = num(form, "odometer_km") ?? v.odometer_km;
  const nextService = num(form, "next_service_km") ?? v.next_service_km;

  const foreign = [...[d1, d2].map((x) => drivers.find((y) => y.id === x)), byId.get(trailer ?? "")].some((x) => x && orgOf(x) !== orgOf(v));
  if (foreign) fail("Водій або причіп належить іншому власнику. Спершу перенесіть його в «Профіль → Чиї фури».");

  // Адмін підтвердив фуру, яку назвав водій при першому вході.
  for (const dId of [d1, d2]) {
    const x = dId ? drivers.find((y) => y.id === dId) : undefined;
    if (x?.requested_vehicle_id) await store.update("drivers", x.id, { requested_vehicle_id: null });
  }

  // Водій може бути лише на одній фурі: знімаємо його з інших, у тому числі з фури партнера.
  const person = (x: string | null) => { const d = drivers.find((y) => y.id === x); return d ? personOf(d) : x; };
  const here = new Set([d1, d2].filter(Boolean).map(person));
  for (const other of all.filter((x) => x.kind === "truck" && x.id !== id)) {
    const gone = ([other.current_driver_id, other.second_driver_id]).filter((x) => x && here.has(person(x)));
    if (!gone.length) continue;
    for (const slot of ["current_driver_id", "second_driver_id"] as const) {
      const dId = other[slot];
      if (dId && gone.includes(dId)) {
        await store.update("vehicles", other.id, { [slot]: null });
        await log("vehicle", other.id, slot, driverName(dId), orgOf(other) === orgOf(v) ? `переведено на ${vName(id)}` : "переведено на іншу фуру");
      }
    }
    await noteCrew(store, other, crewOf(other).filter((x) => !gone.includes(x)));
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
    direction_id: direction,
    odometer_km: odometer,
    next_service_km: nextService,
  });
  if (!form.has("noted")) await noteCrew(store, v, [d1, d2].filter((x): x is string => Boolean(x)));

  const directions = await store.all("directions");
  const dirName = (x: string) => directions.find((d) => d.id === x)?.name ?? x;
  await log("vehicle", id, "status", VEHICLE_STATUS[v.status].label, VEHICLE_STATUS[status].label);
  await log("vehicle", id, "current_driver_id", driverName(v.current_driver_id), driverName(d1));
  await log("vehicle", id, "second_driver_id", driverName(v.second_driver_id), driverName(d2));
  await log("vehicle", id, "direction_id", dirName(v.direction_id), dirName(direction));
  await log("vehicle", id, "odometer_km", v.odometer_km?.toString() ?? null, odometer?.toString() ?? null);
  await log("vehicle", id, "next_service_km", v.next_service_km?.toString() ?? null, nextService?.toString() ?? null);
  await hitch(store, id, trailer, form);
  done();
}

/**
 * Поставити на фуру причіп (або зняти: trailer = null). Каже адмінам і водіям, з якої фури
 * його забрали, а старий іде туди, куди вибрали: old_to = swap (на ту фуру), free, repair, sale, sold, other.
 */
async function hitch(store: Awaited<ReturnType<typeof getStore>>, truckId: string, trailer: string | null, form: FormData) {
  const all = await store.all("vehicles");
  const get = (x: string | null) => all.find((y) => y.id === x);
  const v = get(truckId);
  if (!v) fail("Машину не знайдено");
  const old = get(v.trailer_id);
  if ((old?.id ?? null) === trailer) return;
  const next = get(trailer);
  if (trailer && (!next || next.kind !== "trailer")) fail("Причіп не знайдено");
  if (next && orgOf(next) !== orgOf(v)) fail("Цей причіп в іншому кабінеті. Спершу віддайте його власнику фури в «Профіль → Чиї фури».");
  const holder = next && all.find((x) => x.trailer_id === next.id && x.id !== v.id);
  const pick = str(form, "old_to");
  const swap = pick === "swap" && Boolean(old && holder);
  const out = pick && pick in TRAILER_OUT ? (pick as TrailerOut) : "free";
  const why = [TRAILER_OUT[out].label.toLowerCase(), str(form, "old_note")].filter(Boolean).join(" · ");

  // Один причіп — одна фура: спершу відчіпляємо, потім чіпляємо.
  if (old) await store.update("vehicles", v.id, { trailer_id: null });
  if (holder) await store.update("vehicles", holder.id, { trailer_id: null });
  if (next) {
    await store.update("vehicles", v.id, { trailer_id: next.id });
    await store.update("vehicles", next.id, { status: v.status });
  }
  if (old && swap) await store.update("vehicles", holder!.id, { trailer_id: old.id });
  if (old) await store.update("vehicles", old.id, { status: swap ? holder!.status : TRAILER_OUT[out].status });

  const n = (x?: Vehicle | null) => (x ? vehicleName(x) : null);
  await log("vehicle", v.id, "trailer_id", n(old), n(next));
  if (next) await log("vehicle", next.id, "trailer_id", n(holder), n(v));
  if (holder) await log("vehicle", holder.id, "trailer_id", n(next), swap ? n(old) : `переставлено на ${n(v)}`);
  if (old) await log("vehicle", old.id, "trailer_id", n(v), swap ? n(holder) : null);
  if (old && !swap) await log("vehicle", old.id, "trailer_out", null, why);

  const text = [
    next ? `🔗 Причіп <b>${tgEscape(n(next)!)}</b> тепер за фурою <b>${tgEscape(n(v)!)}</b>.` : `🔗 З фури <b>${tgEscape(n(v)!)}</b> знято причіп.`,
    holder ? `Забрано з фури ${tgEscape(n(holder)!)}: ${swap ? `вона отримала причіп ${tgEscape(n(old)!)}` : "вона лишилась без причепа"}.` : null,
    old && !swap ? `Причіп ${tgEscape(n(old)!)}: ${tgEscape(why)}.` : null,
  ].filter(Boolean).join("\n");
  await notifyAdmins(text);
  for (const x of new Set([...crewOf(v), ...(holder ? crewOf(holder) : [])])) await notifyDriver(x, text);
}

/** «Чиї фури»: замінити причіп на фурі. */
export async function swapTrailer(form: FormData) {
  await requireAdmin();
  await hitch(await crewStore(), req(form, "id"), str(form, "trailer_id"), form);
  done("/profile#owners");
}

/** «Чиї фури»: віддати причіп іншому власнику. to: stay — далі за тією ж фурою, none — без фури, або id фури. */
export async function giveTrailer(form: FormData) {
  await requireMain();
  const store = await crewStore();
  const id = req(form, "trailer_id");
  const owner = req(form, "owner_id");
  const to = str(form, "to") ?? "stay";
  const [all, owners] = await Promise.all([store.all("vehicles"), store.all("owners")]);
  const t = all.find((x) => x.id === id && x.kind === "trailer");
  if (!t) fail("Причіп не знайдено");
  const target = owners.find((o) => o.id === owner);
  if (!target) fail("Власника не знайдено");
  const truck = to === "stay" || to === "none" ? undefined : all.find((x) => x.id === to && x.kind === "truck");
  if (truck ? truck.owner_id !== owner : to !== "stay" && to !== "none") fail("Ця фура не його: виберіть фуру нового власника");
  const holder = all.find((x) => x.trailer_id === id);
  const org = target.kind === "partner" ? target.id : "main";
  // Іде в інший кабінет або лишається без фури: знімаємо з нинішньої.
  if (holder && !truck && (to === "none" || org !== orgOf(t))) await hitch(store, holder.id, null, form);
  else if (!holder && to === "none") {
    const pick = str(form, "old_to");
    if (pick && pick in TRAILER_OUT) {
      await store.update("vehicles", id, { status: TRAILER_OUT[pick as TrailerOut].status });
      await log("vehicle", id, "trailer_out", null, [TRAILER_OUT[pick as TrailerOut].label.toLowerCase(), str(form, "old_note")].filter(Boolean).join(" · "));
    }
  }
  if (t.owner_id !== owner) {
    // З фури, яка лишається в іншому кабінеті, причіп база відчепить сама: пишемо це в її історію.
    if (truck && holder && org !== orgOf(t)) await hitch(store, holder.id, null, new FormData());
    await needDb(store.moveVehicle({ vehicle: id, owner, trailer: false, drivers: false, history: false }));
    // Між кабінетами не пишемо: партнер не має бачити імен наших власників.
    if (org === orgOf(t)) await log("vehicle", id, "owner_id", owners.find((o) => o.id === t.owner_id)?.name ?? null, target.name);
  }
  if (truck) await hitch(store, truck.id, id, form);
  done("/profile#owners");
}

/** Екіпаж міняє й фури партнерів, яких у себе не показуємо, тож наш адмін читає всі кабінети. */
async function crewStore() {
  const me = await requireAdmin();
  return me.main && me.org === "main" ? baseStore() : getStore();
}

/**
 * Картка водія для екіпажу цієї фури. Нашого водія можна поставити на фуру партнера:
 * там він отримує окрему картку (лише ім'я й телефон), ставку в ній пише партнер.
 */
async function crewCard(v: Vehicle, driverId: string | null): Promise<string | null> {
  if (!driverId) return null;
  const me = await requireAdmin();
  const store = await crewStore();
  const drivers = await store.all("drivers");
  const d = drivers.find((x) => x.id === driverId);
  if (!d) fail("Водія не знайдено");
  const org = orgOf(v);
  if (orgOf(d) === org) return d.id;
  // Повертаємо водія на нашу фуру: беремо його основну картку.
  if (d.linked_driver_id && org === "main") return d.linked_driver_id;
  if (!me.main || orgOf(d) !== "main" || d.linked_driver_id) fail("Цей водій належить іншому власнику");
  const card = drivers.find((x) => x.linked_driver_id === d.id && orgOf(x) === org);
  if (card) {
    if (card.status === "inactive") await store.update("drivers", card.id, { status: "working" });
    return card.id;
  }
  const made = await needDb(store.insert("drivers", {
    full_name: d.full_name, phone: d.phone, telegram_chat_id: d.telegram_chat_id, direction_id: v.direction_id, status: "working", pay_note: null, notes: null,
    linked_driver_id: d.id, org_id: org, checked_in_at: new Date().toISOString(),
  }));
  return made.id;
}

const CREW_NOTE = "Зміна екіпажу";

/** Записати зміну екіпажу датою: за нею км з актів ідуть тому, хто був на фурі того дня. */
async function noteCrew(store: Awaited<ReturnType<typeof getStore>>, v: Vehicle, to: string[]) {
  const from = crewOf(v);
  if (from.length === to.length && from.every((x) => to.includes(x))) return;
  const today = todayKyiv();
  const same = (await store.all("handovers")).filter((h) => h.vehicle_id === v.id && h.handed_on === today && h.status !== "pending" && h.status !== "rejected").at(-1);
  if (same) return store.update("handovers", same.id, { to_driver_ids: to });
  await store.insert("handovers", { vehicle_id: v.id, trailer_id: v.trailer_id, handed_on: today, from_driver_ids: from, to_driver_ids: to, odometer_km: null, checklist: {}, notes: CREW_NOTE, media: [] });
}

/** Передача машини: новий екіпаж, пробіг, чек-лист, фото й відео пошкоджень. */
export async function createHandover(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "vehicle_id");
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v) fail("Машину не знайдено");
  const to = [await crewCard(v, str(form, "to_driver_1")), await crewCard(v, str(form, "to_driver_2"))].filter((x): x is string => Boolean(x));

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
  crew.set("noted", "1");
  crew.set("current_driver_id", to[0] ?? "");
  crew.set("second_driver_id", to[1] ?? "");
  const odo = str(form, "odometer_km");
  if (odo) crew.set("odometer_km", odo);
  await updateCrew(crew);
}

// ---------- водії ----------

export async function createDriver(form: FormData) {
  const me = await requireAdmin();
  const store = await getStore();
  const org = str(form, "org_id");
  const d = await store.insert("drivers", {
    ...(me.main && org && me.scope.includes(org) ? { org_id: org } : {}),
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
  await requireAdmin();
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
  await requireAdmin();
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
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const [old] = (await store.all("documents")).filter((d) => d.id === id);
  if (!old) fail("Документ не знайдено");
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
  await requireAdmin();
  const store = await getStore();
  const vehicleId = str(form, "vehicle_id");
  const vehicle = vehicleId
    ? (await store.all("vehicles")).find((v) => v.id === vehicleId)
    : undefined;
  const direction = (vehicle?.direction_id ?? str(form, "direction_id") ?? "np") as DirectionId;
  const directions = await store.all("directions");
  const spentOn = str(form, "spent_on") ?? todayKyiv();
  await assertOpen(spentOn);
  const receipt = await saveReceipt(form);
  const expense = await store.insert("expenses", {
    direction_id: direction,
    vehicle_id: vehicleId,
    driver_id: str(form, "driver_id") ?? vehicle?.current_driver_id ?? null,
    category: req(form, "category") as ExpenseCategory,
    amount: num(form, "amount") ?? 0,
    currency: directions.find((d) => d.id === direction)?.currency ?? "UAH",
    spent_on: spentOn,
    description: str(form, "description"),
    deduct_from_driver: form.get("deduct_from_driver") === "on",
    source: "manual",
    receipt_path: receipt,
    no_document: !receipt,
    wallet: str(form, "wallet"),
    supplier: str(form, "supplier"),
    unpaid: form.get("unpaid") === "on",
  });
  // «Вирахувати з зарплати» одразу потрапляє в рахунок водія.
  if (expense.deduct_from_driver && expense.driver_id) {
    await store.insert("driver_ledger", ledgerRow({
      driver_id: expense.driver_id,
      vehicle_id: expense.vehicle_id,
      on_date: expense.spent_on,
      kind: "deduction",
      amount: signedAmount("deduction", Number(expense.amount)),
      currency: expense.currency,
      description: `${EXPENSE_CATEGORY[expense.category]}${expense.description ? `: ${expense.description}` : ""}`,
      expense_id: expense.id,
      receipt_path: receipt,
    }, (await requireUser()).email));
  }
  done(str(form, "back") ?? "/expenses");
}

/** Рахунок оплачено (або повернути «в борг»). */
export async function setExpensePaid(form: FormData) {
  await requireAdmin();
  const ids = form.getAll("id").filter((x): x is string => typeof x === "string");
  const unpaid = str(form, "unpaid") === "yes";
  const wallet = str(form, "wallet");
  const store = await getStore();
  for (const id of ids) await store.update("expenses", id, { unpaid, ...(wallet ? { wallet } : {}) });
  done(str(form, "back") ?? "/expenses#debts");
}

/** Додати фото чека до вже записаної витрати. */
export async function attachReceipt(form: FormData) {
  await requireAdmin();
  const id = req(form, "id");
  const path = await saveReceipt(form);
  if (path) await (await getStore()).update("expenses", id, { receipt_path: path, no_document: false });
  else fail("Файл не збережено");
  done(str(form, "back") ?? "/expenses");
}

/** Дублі: «це різні чеки» або прибрати зайвий запис. */
export async function resolveDuplicate(form: FormData) {
  await requireAdmin();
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
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "vehicle_id");
  const km = num(form, "odometer_km");
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v || km === null) fail("Вкажіть фуру і пробіг");
  if (v.odometer_km && km < v.odometer_km - 50) fail(`Пробіг менший за попередній (${v.odometer_km.toLocaleString("uk-UA")} км)`);
  await store.update("vehicles", id, { odometer_km: Math.round(km) });
  await log("vehicle", id, "odometer_km", v.odometer_km?.toString() ?? null, Math.round(km).toString());
  const photo = await saveReceipt(form, "photo");
  if (photo) await store.update("vehicles", id, { photos: [...(v.photos ?? []), photo] });
  done(str(form, "back") ?? `/fleet/${id}`);
}

// ---------- фото машини ----------

export async function addVehiclePhotos(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "vehicle_id");
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v) fail("Машину не знайдено");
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
  await requireAdmin();
  const id = req(form, "vehicle_id");
  const path = req(form, "path");
  const store = await getStore();
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v) fail("Машину не знайдено");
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
  const user = await requireAdmin();
  const store = await getStore();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) fail("Виберіть файл");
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
  // Примітка «що куди»: «автономка болти - фура 3031, гайки форсунки 9091».
  const note = str(form, "split_note");
  const segments = note ? parseUploadNote(note, await store.all("vehicles")) : [];
  if (segments.length && items.length) {
    items = await bookItems(store, mail, applyNote(items, segments));
  } else if (segments.length && segments.every((sg) => sg.amount != null)) {
    // ШІ не підключено, але в примітці є суми — рядок на кожну машину.
    items = await bookItems(store, mail, segments.map((sg) => ({
      plate: sg.plate,
      vehicle_id: sg.vehicle_id,
      description: sg.text || files[0].name,
      category,
      amount: sg.amount,
      currency: "UAH",
      spent_on: str(form, "spent_on") ?? todayKyiv(),
      expense_id: null,
    })));
  } else if (segments.length) {
    // Сум немає і ШІ не прочитав рядки: рядок без суми на кожну машину, суму вписати у «Вхідних».
    items = segments.map((sg) => ({ plate: sg.plate, vehicle_id: sg.vehicle_id, description: sg.text || files[0].name, category, amount: null, currency: "UAH", spent_on: str(form, "spent_on") ?? todayKyiv(), expense_id: null }));
  } else if (items.length === 0 && (vehicleId || amount)) {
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
  await requireAdmin();
  const store = await getStore();
  const vehicleId = req(form, "vehicle_id");
  const vehicle = (await store.all("vehicles")).find((v) => v.id === vehicleId);
  if (!vehicle) fail("Машину не знайдено");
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
  await requireAdmin();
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
  await requireAdmin();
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
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const event = (await store.all("calendar_events")).find((e) => e.id === id);
  if (!event) fail("Подію не знайдено");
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
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const event = (await store.all("calendar_events")).find((e) => e.id === id);
  if (event) await store.update("calendar_events", id, { done: !event.done });
  done();
}

/**
 * Візит машини на ремонт: відмітити, що зроблено, а невиконане — перенести на інший день.
 * Для кожної роботи: галочка «done»; поле move_to — куди перенести те, що без галочки.
 */
export async function updateVisit(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const ids = form.getAll("ids").map(String);
  const doneIds = new Set(form.getAll("done").map(String));
  const moveTo = str(form, "move_to");
  const events = await store.all("calendar_events");
  let moved = 0;
  for (const id of ids) {
    const e = events.find((x) => x.id === id);
    if (!e) continue;
    const isDone = doneIds.has(id);
    if (!isDone && moveTo && moveTo !== e.starts_on) {
      const span = e.ends_on ? Math.round((Date.parse(e.ends_on) - Date.parse(e.starts_on)) / 86_400_000) : null;
      await store.update("calendar_events", id, {
        done: false, starts_on: moveTo, ends_on: span === null ? null : new Date(Date.parse(moveTo) + span * 86_400_000).toISOString().slice(0, 10),
        original_starts_on: e.original_starts_on ?? e.starts_on,
      });
      moved++;
    } else if (e.done !== isDone) await store.update("calendar_events", id, { done: isDone });
  }
  const back = str(form, "back") ?? "/calendar";
  done(moved ? `${back}${back.includes("?") ? "&" : "?"}moved=${moved}&to=${moveTo}` : `${back}${back.includes("?") ? "&" : "?"}saved=1`);
}

// ---------- акти від замовника ----------

/** Завантажити акт вручну (той самий розбір, що й для листів з Gmail). */
export async function uploadAct(form: FormData) {
  await requireAdmin();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) fail("Оберіть файл акту");
  const back = str(form, "back") ?? "/expenses";
  const result = await importAct(await getStore(), { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, { source: "upload" });
  revalidatePath("/", "layout");
  redirect(result.status === "skipped" ? back : `${back}${back.includes("?") ? "&" : "?"}act=${result.act.id}#acts`);
}

/** Підтвердити акт: за потреби вказати фуру, і дохід зарахується. */
export async function confirmAct(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const act = (await store.all("acts")).find((a) => a.id === id);
  if (!act) fail("Акт не знайдено");
  const vehicleId = str(form, "vehicle_id") ?? act.vehicle_id;
  const vehicle = (await store.all("vehicles")).find((v) => v.id === vehicleId);
  if (!vehicle) fail("Вкажіть фуру для акту");
  const patch = { vehicle_id: vehicle.id, direction_id: vehicle.direction_id, status: "confirmed" as const };
  await store.update("acts", id, patch);
  await creditAct(store, { ...act, ...patch });
  await log("act", id, "status", "на перевірці", `зараховано на ${vehicleName(vehicle)}`);
  done(str(form, "back") ?? "/expenses");
}

/** Відхилити акт (дубль, помилка в листі). Зарахований дохід з нього не створюється. */
export async function rejectAct(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  await store.update("acts", id, { status: "rejected" });
  await log("act", id, "status", "на перевірці", "відхилено");
  done(str(form, "back") ?? "/expenses");
}

// ---------- вхідні листи ----------

async function inboxStatusAfter(store: Awaited<ReturnType<typeof getStore>>, id: string, items: InboxItem[]) {
  const status = items.length > 0 && items.every(itemDone) ? "done" : "review";
  await store.update("inbox", id, { items, status });
}

/**
 * Рознести рядок листа на машину: index — номер рядка від ШІ,
 * або без index — новий рядок, вписаний вручну (коли ШІ не впорався).
 */
export async function assignInboxItem(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const mail = (await store.all("inbox")).find((m) => m.id === id);
  if (!mail) fail("Лист не знайдено");
  const vehicle = (await store.all("vehicles")).find((v) => v.id === req(form, "vehicle_id"));
  if (!vehicle) fail("Оберіть машину");
  const amount = num(form, "amount");
  if (!amount || amount <= 0) fail("Вкажіть суму");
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
  await requireAdmin();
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
  if (!mail) fail("Лист не знайдено");
  const { items, moves } = await applySplit(store, mail, rows(mail), todayKyiv());
  const vehicles = await store.all("vehicles");
  const name = (vid: string | null) => (vid ? vehicleName(vehicles.find((v) => v.id === vid)) : null);
  for (const m of moves) {
    if (m.from) await log("vehicle", m.from, "expense", `${m.text}`, m.to ? `перенесено на ${name(m.to)}` : "знято");
    if (m.to) await log("vehicle", m.to, "expense", m.from ? `з ${name(m.from)}` : null, `${m.text}`);
  }
  if (then) {
    const next = then(items);
    await store.update("inbox", id, { items: next, status: next.every(itemDone) ? "done" : "review" });
  }
}

/**
 * Таблиця розподілу рахунку: для кожної позиції — машина, сума, категорія.
 * Кнопка «÷» (name="split") ще й ділить позицію на дві частини.
 */
export async function saveInboxSplit(form: FormData) {
  await requireAdmin();
  // Кнопка «📦 На склад» у рядку: ця позиція йде на склад, а не на машину.
  if (form.has("to_stock")) return inboxItemToStock(form);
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

/**
 * Позиція рахунку йде на склад, а не на машину: шини стають шинами складу (по одній на штуку),
 * решта — запчастиною з кількістю. Витрата на машину з'явиться, коли поставите чи видасте.
 */
async function inboxItemToStock(form: FormData) {
  const store = await getStore();
  const id = req(form, "id");
  const index = Number(req(form, "to_stock"));
  const mail = (await store.all("inbox")).find((m) => m.id === id);
  const item = mail?.items[index];
  if (!mail || !item) fail("Позицію не знайдено");
  if (item.stock_ids?.length) done(`/inbox?open=${id}#mail-${id}`);
  const description = str(form, `description_${index}`) ?? item.description;
  const category = (str(form, `category_${index}`) ?? item.category) as InboxItem["category"];
  const amount = num(form, `amount_${index}`) ?? item.amount ?? 0;
  const qty = stockQty(description);
  const date = item.spent_on ?? todayKyiv();
  if (item.expense_id) await store.remove("expenses", item.expense_id);
  const ids: string[] = [];
  const g = guessGroup(description);
  if (g === "Шини" || g === "Диски" || (category === "tires" && g === "Інше")) {
    const n = Math.min(20, Math.round(qty));
    const rim = g === "Диски";
    for (let i = 0; i < n; i++) {
      const t = await store.insert("tires", {
        kind: rim ? "rim" : "tire", brand: description, size: null, serial: null, year: null, tread_mm: null, km_before: 0, notes: null,
        price: amount ? Math.round((amount / n) * 100) / 100 : null, supplier: mail.supplier, vehicle_id: null, position: null, status: "stock",
        installed_on: null, installed_km: null, added_on: date, inbox_id: mail.id,
      });
      ids.push(t.id);
    }
  } else {
    const p = await store.insert("parts", {
      name: description, category: guessGroup(description), qty, unit: "шт", price: amount ? Math.round((amount / qty) * 100) / 100 : null,
      supplier: mail.supplier, notes: mail.subject, added_on: date, inbox_id: mail.id,
    });
    ids.push(p.id);
  }
  const items = mail.items.map((x, i) => (i === index ? { ...x, description, category, amount, vehicle_id: null, expense_id: null, stock_ids: ids } : x));
  await store.update("inbox", id, { items, status: items.every(itemDone) ? "done" : "review" });
  done(`/inbox?open=${id}#mail-${id}`);
}

/** Записати всі позиції листа на одну машину (або перенести все з однієї на іншу). */
export async function assignAllInbox(form: FormData) {
  await requireAdmin();
  const id = req(form, "id");
  const vehicleId = req(form, "vehicle_id");
  await saveSplit(id, (mail) =>
    mail.items.map((i) => ({ vehicle_id: vehicleId, amount: i.amount, category: i.category, description: i.description })),
  );
  done(`/inbox?open=${id}#mail-${id}`);
}

// ---------- рахунок водія, погодження, закриття місяця ----------

async function closedMonths() {
  return (await (await getOrgStore()).all("month_closes")).map((m) => m.month);
}

/** Закритий місяць не змінюється: нові записи йдуть датою наступного. */
async function assertOpen(date: string) {
  if (isClosed(await closedMonths(), date))
    fail(`Місяць ${monthOf(date)} закрито. Внесіть запис датою відкритого місяця або відкрийте місяць знову.`);
}

function ledgerRow(p: Partial<LedgerEntry> & Pick<LedgerEntry, "driver_id" | "kind" | "amount" | "on_date">, by: string | null): Partial<LedgerEntry> {
  return {
    vehicle_id: null,
    currency: "UAH",
    description: null,
    status: "approved",
    payer: null,
    receipt_path: null,
    expense_id: null,
    source: "admin",
    created_by: by,
    created_at: new Date().toISOString(),
    decided_by: by,
    decided_at: new Date().toISOString(),
    reject_reason: null,
    ...p,
  };
}

async function truckExpense(p: { vehicle_id: string | null; driver_id: string; amount: number; date: string; description: string | null; category: ExpenseCategory; receipt: string | null; wallet: string }) {
  const store = await getStore();
  const v = p.vehicle_id ? (await store.all("vehicles")).find((x) => x.id === p.vehicle_id) : undefined;
  return store.insert("expenses", {
    direction_id: v?.direction_id ?? "np",
    vehicle_id: p.vehicle_id,
    driver_id: p.driver_id,
    category: p.category,
    amount: Math.abs(p.amount),
    currency: "UAH",
    spent_on: p.date,
    description: p.description,
    deduct_from_driver: false,
    source: "manual",
    receipt_path: p.receipt,
    no_document: !p.receipt,
    wallet: p.wallet,
  });
}

/** Адмін вносить запис у рахунок водія: доплата, аванс, штраф, виплата, виправлення. */
export async function addLedgerEntry(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const driverId = req(form, "driver_id");
  const kind = req(form, "kind") as LedgerKind;
  if (!(kind in LEDGER_KIND)) fail("Невідомий вид запису");
  const date = str(form, "on_date") ?? todayKyiv();
  await assertOpen(date);
  const amount = signedAmount(kind, num(form, "amount") ?? 0);
  if (!amount) fail("Вкажіть суму");
  const vehicleId = str(form, "vehicle_id");
  const receipt = await saveReceipt(form);
  const description = str(form, "description");
  let expenseId: string | null = null;
  // Мийка чи ремонт, які водій оплатив, — це ще й витрата фури.
  if (form.get("also_expense") === "on" && amount > 0) {
    const e = await truckExpense({ vehicle_id: vehicleId, driver_id: driverId, amount, date, description, category: (str(form, "category") ?? "other") as ExpenseCategory, receipt, wallet: "Водій заплатив" });
    expenseId = e.id;
  }
  const entry = await store.insert("driver_ledger", ledgerRow({ driver_id: driverId, vehicle_id: vehicleId, on_date: date, kind, amount, description, receipt_path: receipt, expense_id: expenseId }, admin.email));
  await log("ledger", driverId, kind, null, `${LEDGER_KIND[kind].label}: ${amount} ₴${description ? `, ${description}` : ""}`);
  if (kind === "payout" && str(form, "wallet")) await store.update("driver_ledger", entry.id, { description: [description, `з: ${str(form, "wallet")}`].filter(Boolean).join(" · ") });
  done(str(form, "back") ?? `/drivers/${driverId}?tab=pay`);
}

/**
 * Водій із кабінету: «Я заплатив». Лише по своїй фурі чи причепу, і з фото чека.
 * Без чека — «надішлю пізніше» або «чека не дали» (тоді фото покупки і причина).
 * Чекає на затвердження адміна.
 */
export async function driverReportPayment(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const amount = Math.abs(num(form, "amount") ?? 0);
  if (!amount) fail("Вкажіть суму");
  const mine = unitsOfDriver(await store.all("vehicles"), me.driverId);
  const vehicleId = str(form, "vehicle_id") ?? mine.truck?.id ?? null;
  if (!vehicleId || !mine.ids.includes(vehicleId)) fail("Витрату можна внести лише на свою фуру чи причіп");
  const mode = str(form, "receipt_mode") ?? "receipt";
  const receipt = mode === "later" ? null : await saveReceipt(form);
  if (mode === "receipt" && !receipt) fail("Додайте фото чека. Якщо чека немає, виберіть «Надішлю пізніше» або «Чека не дали».");
  if (mode === "not_given" && !receipt) fail("Чека не дали — сфотографуйте покупку, роботу чи місце");
  const reason = mode === "not_given" ? str(form, "no_receipt_reason") ?? "чека не дали" : null;
  const description = [str(form, "description"), reason ? `без чека: ${reason}` : null].filter(Boolean).join(" · ");
  const entry = await store.insert("driver_ledger", ledgerRow({
    driver_id: me.driverId,
    vehicle_id: vehicleId,
    on_date: todayKyiv(),
    kind: "reimburse",
    amount,
    description,
    receipt_path: receipt,
    no_receipt: mode === "later" ? "later" : mode === "not_given" ? "not_given" : null,
    status: "pending",
    payer: str(form, "payer") === "driver" ? "driver" : null,
    source: "driver",
    decided_by: null,
    decided_at: null,
  }, me.email));
  await postNotice(`ledger:${entry.id}`);
  done("/me?sent=1");
}

/** Водій досилає чек до свого запису, де обіцяв «надішлю пізніше». */
export async function driverAttachReceipt(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const id = req(form, "id");
  const entry = (await store.all("driver_ledger")).find((e) => e.id === id && e.driver_id === me.driverId);
  if (!entry) fail("Запис не знайдено");
  const receipt = await saveReceipt(form);
  if (!receipt) fail("Додайте фото чека");
  await store.update("driver_ledger", id, { receipt_path: receipt, no_receipt: null });
  if (entry.expense_id) await store.update("expenses", entry.expense_id, { receipt_path: receipt, no_document: false });
  done("/me?sent=receipt");
}

/** Позначка «компенсовано»: фірма віддала водію гроші одразу, до зарплати не додається. */
export async function setCompensated(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const entry = (await store.all("driver_ledger")).find((e) => e.id === id);
  if (!entry || entry.kind !== "reimburse" || entry.payer !== "company") fail("Компенсувати можна лише витрату водія за рахунок фірми");
  await assertOpen(entry.on_date);
  const on = form.get("value") !== "off";
  await store.update("driver_ledger", id, { compensated_at: on ? new Date().toISOString() : null });
  await log("ledger", entry.driver_id, "compensated", on ? "до зарплати" : "компенсовано", on ? `компенсовано ${entry.amount} ₴ (${admin.email ?? "адмін"})` : "до зарплати");
  done(str(form, "back") ?? `/drivers/${entry.driver_id}?tab=pay`);
}

/** Адмін вирішує: за рахунок фірми, за рахунок водія, або відхилити. */
export async function decideLedger(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const entry = (await store.all("driver_ledger")).find((e) => e.id === id);
  if (!entry) fail("Запис не знайдено");
  if (entry.status !== "pending") return done(str(form, "back") ?? "/approvals");
  const decision = req(form, "decision");
  const amount = Math.abs(num(form, "amount") ?? entry.amount);
  const vehicleId = str(form, "vehicle_id") ?? entry.vehicle_id;
  const stamp = { decided_by: admin.email, decided_at: new Date().toISOString() };
  if (decision === "reject") {
    await store.update("driver_ledger", id, { status: "rejected", reject_reason: str(form, "reason"), ...stamp });
  } else {
    const payer = decision === "driver" ? "driver" : "company";
    // «За рахунок фірми · компенсовано зараз»: гроші віддали на місці, до зарплати не йде.
    const compensated = decision === "company_paid" ? new Date().toISOString() : null;
    // Якщо місяць запису вже закрито — проводимо сьогоднішньою датою.
    const date = isClosed(await closedMonths(), entry.on_date) ? todayKyiv() : entry.on_date;
    let expenseId: string | null = null;
    if (payer === "company") {
      const e = await truckExpense({ vehicle_id: vehicleId, driver_id: entry.driver_id, amount, date, description: entry.description, category: (str(form, "category") ?? "other") as ExpenseCategory, receipt: entry.receipt_path, wallet: "Водій заплатив" });
      expenseId = e.id;
    }
    await store.update("driver_ledger", id, { status: "approved", payer, amount, vehicle_id: vehicleId, on_date: date, expense_id: expenseId, compensated_at: compensated, ...stamp });
  }
  const verdict = decision === "reject" ? "відхилено" : decision === "driver" ? "за рахунок водія" : `за рахунок фірми, ${amount} ₴${decision === "company_paid" ? ", компенсовано одразу" : ", до зарплати"}`;
  await log("ledger", entry.driver_id, "decision", `${entry.amount} ₴ ${entry.description ?? ""}`.trim(), verdict);
  const by = await deciderName(admin.email);
  await closeNotice(`ledger:${id}`, `${decision === "reject" ? "✕" : "✓"} ${by}: ${verdict}`);
  await notifyDriver(entry.driver_id, `${decision === "reject" ? "✕" : "✓"} ${entry.amount} ₴ ${tgEscape(entry.description ?? "")}: ${verdict}${decision === "reject" && str(form, "reason") ? `\nПричина: ${tgEscape(str(form, "reason")!)}` : ""}`);
  done(str(form, "back") ?? "/approvals");
}

/** Шаблони зарплати з бази, а поки таблиці немає — стандартні три. */
async function payTemplates(store: Awaited<ReturnType<typeof getStore>>, org: string) {
  const rows = await store.all("pay_templates").catch(() => null);
  return withDefaults(rows?.filter((t) => orgOf(t) === org), org);
}

const NEED_DB = "Спершу оновіть базу: Supabase → SQL Editor → вставте найновіший файл оновлення (зараз 0014_driver_only_own_truck.sql) → Run";

/** Запис, що потребує нових колонок бази: зрозуміла підказка, якщо базу ще не оновили. */
async function needDb<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/column|relation|does not exist|schema cache/i.test(m)) fail(NEED_DB);
    throw e;
  }
}

/** Шаблон зарплати водія, своя ставка чи відрахування, і пошта для входу в кабінет. */
export async function updateDriverPay(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const x = (await store.all("drivers")).find((d) => d.id === id);
  if (!x) fail("Водія не знайдено");
  const list = await payTemplates(store, orgOf(x));
  const tplId = str(form, "pay_template_id");
  const tpl = list.find((t) => t.id === tplId) ?? null;
  let rate = num(form, "km_rate");
  let ded = num(form, "pay_deduction");
  // Те саме, що в шаблоні, не зберігаємо як «своє»: зміна шаблону тоді дійде й до цього водія.
  if (tpl && rate === Number(tpl.km_rate)) rate = null;
  if (tpl && ded === Number(tpl.monthly_deduction)) ded = null;
  const email = str(form, "email")?.toLowerCase() ?? null;
  const patch = form.has("pay_template_id") ? { km_rate: rate, pay_template_id: tpl?.id ?? null, pay_deduction: ded, email } : { km_rate: rate, email };
  await needDb(store.update("drivers", id, patch));
  const label = (t: string | null | undefined, r: number | null | undefined) => [list.find((y) => y.id === t)?.name, r != null ? `${r} ₴/км` : null].filter(Boolean).join(", ") || null;
  if (x.pay_template_id !== (tpl?.id ?? null) || x.km_rate !== rate || (x.pay_deduction ?? null) !== ded)
    await log("driver", id, "pay", label(x.pay_template_id, x.km_rate), label(tpl?.id, rate) + (ded != null ? `, відрахування ${ded} ₴` : ""));
  done(str(form, "back") ?? `/drivers/${id}?tab=pay`);
}

/** Створити або змінити шаблон зарплати. Зміна діє на всіх водіїв цього шаблону (крім тих, у кого своя ставка). */
export async function savePayTemplate(form: FormData) {
  await requireAdmin();
  const store = await getOrgStore();
  const name = str(form, "name");
  const rate = num(form, "km_rate");
  if (!name) fail("Напишіть назву шаблону");
  if (rate == null || rate <= 0) fail("Вкажіть ставку за км");
  const row = { name, km_rate: rate, monthly_deduction: Math.max(0, num(form, "monthly_deduction") ?? 0), np_offset: form.get("np_offset") === "on", note: str(form, "note") };
  const id = str(form, "id");
  const saved = await needDb(store.all("pay_templates"));
  if (!saved.length) {
    // Перше збереження: записуємо в базу стандартні шаблони, щоб водії не загубили свої.
    for (const t of withDefaults(null, (await getRole()).org)) await needDb(store.insert("pay_templates", t));
  }
  const now = await store.all("pay_templates");
  const old = now.find((t) => t.id === id);
  if (old) await store.update("pay_templates", old.id, row);
  else await store.insert("pay_templates", { ...row, sort: Math.max(0, ...now.map((t) => t.sort)) + 1 });
  await log("month", "pay_templates", "template", old ? `${old.name}: ${old.km_rate} ₴/км` : null, `${name}: ${rate} ₴/км${row.monthly_deduction ? ` − ${row.monthly_deduction} ₴` : ""}${row.np_offset ? " − пошта" : ""}`);
  done(str(form, "back") ?? "/payroll#templates");
}

/** Прибрати шаблон, на якому немає водіїв. */
export async function deletePayTemplate(form: FormData) {
  await requireAdmin();
  const store = await getOrgStore();
  const id = req(form, "id");
  const users = (await store.all("drivers")).filter((d) => d.pay_template_id === id);
  if (users.length) fail(`На цьому шаблоні ${users.length} водіїв. Спершу переведіть їх на інший.`);
  await needDb(store.remove("pay_templates", id));
  done(str(form, "back") ?? "/payroll#templates");
}

/** Кому який шаблон: одним збереженням для всіх водіїв. */
export async function assignPayTemplates(form: FormData) {
  await requireAdmin();
  const store = await getOrgStore();
  const list = await payTemplates(store, (await getRole()).org);
  const drivers = await store.all("drivers");
  if (!(await store.all("pay_templates").catch(() => [])).length) fail(NEED_DB.replace("Спершу оновіть базу", "Спершу збережіть будь-який шаблон (або оновіть базу)"));
  const all = str(form, "all");
  for (const d of drivers) {
    const v = all ?? (form.has(`t_${d.id}`) ? str(form, `t_${d.id}`) : undefined);
    if (v === undefined) continue;
    const next = list.some((t) => t.id === v) ? v : null;
    if ((d.pay_template_id ?? null) !== next) await needDb(store.update("drivers", d.id, { pay_template_id: next }));
  }
  done(str(form, "back") ?? "/payroll#templates");
}

/** Закрити місяць: нарахувати км, зафіксувати розрахункові листи і цифри місяця. */
export async function closeMonth(form: FormData) {
  const admin = await requireAdmin();
  const month = req(form, "month");
  if (!/^\d{4}-\d{2}$/.test(month)) fail("Невірний місяць");
  const all = await getStore();
  const waiting = [...(await all.all("driver_ledger")).filter((e) => admin.pay.includes(orgOf(e)) && e.status === "pending" && monthOf(e.on_date) <= month), ...(await all.all("km_reports")).filter((r) => admin.pay.includes(orgOf(r)) && r.status === "pending" && r.month <= month)];
  if (waiting.length && form.get("force") !== "yes")
    fail(`Спершу вирішіть ${waiting.length} записів водіїв, що чекають на погодження`);
  // Разом зі своїм місяцем закриваємо й кабінети партнерів, чиї фури ведемо.
  const base = await baseStore();
  for (const org of admin.pay) await closeCabinet(orgStore(base, org), org, month, admin.email);
  await log("month", month, "close", null, `місяць ${month} закрито`);
  done(`/payroll?month=${month}#close`);
}

async function closeCabinet(store: Awaited<ReturnType<typeof getStore>>, org: string, month: string, by: string | null) {
  if ((await store.all("month_closes")).some((m) => m.month === month)) return;
  const [drivers, ledger, acts, actLines, allVehicles, handovers, expenses, income, kmRates, kmReports, templates] = await Promise.all([
    store.all("drivers"), store.all("driver_ledger"), store.all("acts"), store.all("act_lines"), store.all("vehicles"),
    store.all("handovers"), store.all("expenses"), store.all("income"), store.all("km_rates"), store.all("km_reports"), payTemplates(store, org),
  ]);
  const lastDay = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
  const now = new Date().toISOString();
  let payroll = 0;
  for (const driver of drivers) {
    const p = draftPayslip(driver, month, { ledger, acts, actLines, allVehicles, handovers, kmReports, payTemplates: templates });
    if (!p.lines.length && !p.opening) continue;
    const alreadyKm = ledger.some((e) => e.driver_id === driver.id && e.kind === "km_pay" && monthOf(e.on_date) === month);
    if (!alreadyKm) {
      const kmLine = p.lines.find((l) => l.kind === "km_pay" && l.date === lastDay);
      if (p.km_pay) await store.insert("driver_ledger", ledgerRow({ driver_id: driver.id, on_date: lastDay, kind: "km_pay", amount: p.km_pay, description: kmLine?.description ?? `${p.km.toLocaleString("uk-UA")} км × ${p.km_rate} ₴`, source: "auto" }, by));
      if (p.deduction) await store.insert("driver_ledger", ledgerRow({ driver_id: driver.id, on_date: lastDay, kind: "deduction", amount: -p.deduction, description: FIXED_TEXT, source: "auto" }, by));
      if (p.np_paid) await store.insert("driver_ledger", ledgerRow({ driver_id: driver.id, on_date: lastDay, kind: "deduction", amount: -p.np_paid, description: NP_PAID_TEXT, source: "auto" }, by));
    }
    await store.insert("payslips", { driver_id: driver.id, month, currency: "UAH", km: p.km, km_rate: p.km_rate, km_pay: p.km_pay, opening: p.opening, plus: p.plus, minus: p.minus, closing: p.closing, lines: p.lines, closed_at: now, closed_by: by });
    payroll += p.net_pay;
  }
  const { revenueFor, inMonth, expenseTotal } = await import("./domain");
  const mExp = expenses.filter((e) => inMonth(e.spent_on, month) && e.currency === "UAH");
  await store.insert("month_closes", {
    month,
    closed_at: now,
    closed_by: by,
    summary: {
      revenue: revenueFor(income.filter((x) => inMonth(x.period_to, month) && x.direction_id === "np"), kmRates),
      expenses: expenseTotal(mExp),
      no_document: expenseTotal(mExp.filter((e) => e.no_document)),
      debts: expenseTotal(expenses.filter((e) => e.unpaid)),
      payroll: Math.round(payroll * 100) / 100,
    },
  });
}

/** Відкрити місяць знову (якщо знайшли помилку). Нарахування за км і листи цього місяця прибираються. */
export async function reopenMonth(form: FormData) {
  const me = await requireAdmin();
  const month = req(form, "month");
  const base = await baseStore();
  for (const org of me.pay) await reopenCabinet(orgStore(base, org), month);
  await log("month", month, "close", "закрито", "відкрито знову");
  done(`/payroll?month=${month}#close`);
}

async function reopenCabinet(store: Awaited<ReturnType<typeof getStore>>, month: string) {
  for (const m of (await store.all("month_closes")).filter((x) => x.month === month)) await store.remove("month_closes", m.id);
  for (const p of (await store.all("payslips")).filter((x) => x.month === month)) await store.remove("payslips", p.id);
  for (const e of (await store.all("driver_ledger")).filter((x) => (x.kind === "km_pay" || x.kind === "deduction") && x.source === "auto" && monthOf(x.on_date) === month))
    await store.remove("driver_ledger", e.id);
}

/** Демо: подивитися програму очима водія. */
export async function previewAsDriver(form: FormData) {
  if (supabaseConfigured()) return;
  await setPreviewDriver(str(form, "driver_id"));
  redirect(str(form, "driver_id") ? "/me" : "/");
}

/** Водій вносить пробіг своєї фури. */
export async function driverOdometer(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const id = req(form, "vehicle_id");
  const v = (await store.all("vehicles")).find((x) => x.id === id);
  if (!v || (v.current_driver_id !== me.driverId && v.second_driver_id !== me.driverId)) fail("Це не ваша фура");
  const km = num(form, "odometer_km");
  if (km === null || (v.odometer_km && km < v.odometer_km - 50)) fail("Перевірте пробіг: він менший за попередній");
  await store.update("vehicles", id, { odometer_km: Math.round(km) });
  await log("vehicle", id, "odometer_km", v.odometer_km?.toString() ?? null, Math.round(km).toString());
  done("/me?sent=km");
}

// ---------- шини ----------

/** Чи може водій відмічати колеса цієї машини: його фура або причіп на ній. */
async function driverOwnsUnit(driverId: string, vehicleId: string) {
  const vehicles = await (await getStore()).all("vehicles");
  const truck = vehicles.find((v) => v.current_driver_id === driverId || v.second_driver_id === driverId);
  return Boolean(truck && (truck.id === vehicleId || truck.trailer_id === vehicleId));
}

/**
 * Відмітка на колесі: пробито, пошкоджено, відремонтовано, заміряно протектор.
 * Водій тисне на колесо в схемі — довго пояснювати не треба.
 */
export async function reportTire(form: FormData) {
  const role = await (await import("./session")).getRole();
  const store = await getStore();
  const vehicleId = req(form, "vehicle_id");
  const position = req(form, "position");
  const kind = req(form, "kind") as import("./types").TireEvent["kind"];
  if (!["puncture", "damage", "repair", "tread"].includes(kind)) fail("Невідома відмітка");
  if (role.role === "driver" && (kind === "repair" || !(await driverOwnsUnit(role.driverId, vehicleId)))) fail("Можна відмітити лише колеса своєї фури і причепа");
  const vehicles = await store.all("vehicles");
  const v = vehicles.find((x) => x.id === vehicleId);
  if (!v) fail("Машину не знайдено");
  const tire = (await store.all("tires")).find((t) => t.vehicle_id === vehicleId && t.position === position && t.status === "on");
  const photo = await saveReceipt(form, "photo");
  const tread = num(form, "tread_mm");
  const driver = role.role === "driver" ? (await store.all("drivers")).find((d) => d.id === role.driverId) : null;
  await store.insert("tire_events", {
    tire_id: tire?.id ?? null,
    vehicle_id: vehicleId,
    position,
    date: str(form, "date") ?? todayKyiv(),
    kind,
    odometer_km: v.odometer_km,
    note: [str(form, "note"), tread != null ? `протектор ${tread} мм` : null].filter(Boolean).join(" · ") || null,
    photo_path: photo,
    by: driver?.full_name ?? role.email,
    source: role.role === "driver" ? "driver" : "admin",
    created_at: new Date().toISOString(),
  });
  if (tire && tread != null) await store.update("tires", tire.id, { tread_mm: tread });
  done(str(form, "back") ?? (role.role === "driver" ? "/me?sent=tire" : `/fleet/${vehicleId}?tab=tires&pos=${position}`));
}

type Store = Awaited<ReturnType<typeof getStore>>;

/**
 * Поставити шину (чи диск) зі складу на позицію машини. Те, що там стояло того ж
 * виду, знімається: на склад, у ремонт чи списується. Усе пишеться в історію колеса.
 */
async function mountTire(store: Store, p: { vehicleId: string; position: string; tireId: string; date: string; odo: number | null; oldTo: "stock" | "repair" | "scrapped"; by: string | null; source?: "admin" | "driver" }) {
  const tires = await store.all("tires");
  const fresh = tires.find((t) => t.id === p.tireId);
  if (!fresh) fail("Шину не знайдено");
  if (fresh.status === "on") fail("Ця шина вже стоїть на машині");
  const rim = fresh.kind === "rim";
  const now = new Date().toISOString();
  const ev = (tire_id: string | null, kind: import("./types").TireEvent["kind"], note: string | null) =>
    store.insert("tire_events", { tire_id, vehicle_id: p.vehicleId, position: p.position, date: p.date, kind, odometer_km: p.odo, note, photo_path: null, by: p.by, source: p.source ?? "admin", created_at: now });
  const old = tires.find((t) => t.vehicle_id === p.vehicleId && t.position === p.position && t.status === "on" && (t.kind === "rim") === rim);
  if (old) {
    const run = (old.km_before ?? 0) + (p.odo != null && old.installed_km != null ? Math.max(0, p.odo - old.installed_km) : 0);
    await store.update("tires", old.id, { vehicle_id: null, position: null, status: p.oldTo, km_before: run, installed_km: null });
    await ev(old.id, p.oldTo === "scrapped" ? "scrap" : "remove", `${rim ? "диск " : ""}${p.oldTo === "stock" ? "на склад" : p.oldTo === "repair" ? "в ремонт" : "списано"}, пройшла ${run.toLocaleString("uk-UA")} км`);
  }
  // Куплене на склад стає витратою машини, коли його вперше поставили.
  let expense_id = fresh.expense_id ?? null;
  if (!expense_id && fresh.price) {
    const v = (await store.all("vehicles")).find((x) => x.id === p.vehicleId);
    const e = await store.insert("expenses", {
      direction_id: v?.direction_id ?? "np", vehicle_id: p.vehicleId, driver_id: null, category: "tires", amount: fresh.price, currency: "UAH", spent_on: p.date,
      description: `Зі складу: ${[rim ? "диск" : "шина", fresh.brand, fresh.size].filter(Boolean).join(" ")} на ${p.position}`, deduct_from_driver: false,
      source: "stock", no_document: !fresh.inbox_id, inbox_id: fresh.inbox_id ?? null, supplier: fresh.supplier ?? null,
    });
    expense_id = e.id;
  }
  await store.update("tires", fresh.id, { vehicle_id: p.vehicleId, position: p.position, status: "on", installed_on: p.date, installed_km: p.odo, expense_id });
  await ev(fresh.id, "install", [rim ? "диск" : null, fresh.brand, fresh.size, fresh.year ? `${fresh.year} р.` : null].filter(Boolean).join(" ") || null);
  await log("vehicle", p.vehicleId, "tire", old ? `${p.position}: ${old.brand ?? "шина"}` : null, `${p.position}: ${fresh.brand ?? "шина"} зі складу`);
}

function stockFields(form: FormData) {
  const kind = str(form, "kind");
  return {
    kind: (kind === "rim" || kind === "wheel" ? kind : "tire") as "tire" | "rim" | "wheel",
    brand: str(form, "brand"),
    size: str(form, "size"),
    serial: str(form, "serial"),
    year: num(form, "year"),
    tread_mm: num(form, "tread_mm"),
    km_before: num(form, "km_before") ?? 0,
    price: num(form, "price"),
    supplier: str(form, "supplier"),
    notes: str(form, "notes"),
  };
}

/** Заміна шини: стара йде на склад, у ремонт чи списується; нова — зі складу або нова покупка. */
export async function replaceTire(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const vehicleId = req(form, "vehicle_id");
  const position = req(form, "position");
  const v = (await store.all("vehicles")).find((x) => x.id === vehicleId);
  if (!v) fail("Машину не знайдено");
  const odo = num(form, "odometer_km") ?? v.odometer_km;
  const date = str(form, "date") ?? todayKyiv();
  let tireId = str(form, "stock_id");
  if (!tireId) {
    const f = stockFields(form);
    const t = await store.insert("tires", { ...f, vehicle_id: null, position: null, status: "stock", installed_on: null, installed_km: null, added_on: date });
    tireId = t.id;
    if (f.price) {
      const e = await store.insert("expenses", {
        direction_id: v.direction_id, vehicle_id: vehicleId, driver_id: null, category: "tires", amount: f.price, currency: "UAH", spent_on: date,
        description: `Шина ${[f.brand, f.size].filter(Boolean).join(" ")} на ${position}`, deduct_from_driver: false, source: "manual",
        no_document: true, supplier: f.supplier,
      });
      await store.update("tires", t.id, { expense_id: e.id });
    }
  }
  await mountTire(store, { vehicleId, position, tireId, date, odo, oldTo: (str(form, "old_to") ?? "stock") as "stock" | "repair" | "scrapped", by: admin.email });
  done(`/fleet/${vehicleId}?tab=tires&pos=${position}`);
}

// ---------- заміна кількох коліс ----------

type OldTo = "stock" | "repair" | "scrapped";

/** Вибрані колеса з форми: «машина:позиція», згруповані по машинах. */
function pickedWheels(form: FormData, vehicles: import("./types").Vehicle[]) {
  const byVehicle = new Map<string, string[]>();
  for (const raw of form.getAll("wheel")) {
    const [vid, pos] = String(raw).split(":");
    const v = vehicles.find((x) => x.id === vid);
    if (!v || !pos || !wheelPositions(v).some((p) => p.code === pos)) continue;
    byVehicle.set(vid, [...(byVehicle.get(vid) ?? []), pos]);
  }
  if (byVehicle.size === 0) fail("Виберіть колеса, які замінили");
  return byVehicle;
}

function newTireFields(form: FormData) {
  const isNew = str(form, "condition") !== "used";
  const kmBefore = isNew ? 0 : num(form, "km_before");
  if (!isNew && kmBefore == null) fail("Вкажіть, скільки шини вже пройшли, або виберіть «Нові»");
  const oldTo = (str(form, "old_to") ?? "stock") as OldTo;
  if (!["stock", "repair", "scrapped"].includes(oldTo)) fail("Куди старі шини?");
  return { brand: str(form, "brand"), size: str(form, "size"), year: num(form, "year"), is_new: isNew, km_before: kmBefore ?? 0, tread_mm: num(form, "tread_mm"), old_to: oldTo };
}

/** Поставити нові шини на кілька позицій однієї машини. */
async function mountNewTires(
  store: Store,
  v: import("./types").Vehicle,
  positions: string[],
  f: ReturnType<typeof newTireFields>,
  p: { date: string; odo: number | null; by: string | null; source: "admin" | "driver"; price?: number | null; supplier?: string | null },
) {
  let expense_id: string | null = null;
  if (p.price) {
    const e = await store.insert("expenses", {
      direction_id: v.direction_id, vehicle_id: v.id, driver_id: null, category: "tires", amount: p.price * positions.length, currency: "UAH", spent_on: p.date,
      description: `${positions.length} шин ${[f.brand, f.size].filter(Boolean).join(" ")} на ${positions.join(", ")}`, deduct_from_driver: false, source: "manual",
      no_document: true, supplier: p.supplier ?? null,
    });
    expense_id = e.id;
  }
  for (const position of positions) {
    const t = await store.insert("tires", {
      kind: "tire", brand: f.brand, size: f.size, serial: null, year: f.year, tread_mm: f.tread_mm, km_before: f.km_before, price: p.price ?? null, supplier: p.supplier ?? null,
      notes: f.is_new ? "нова" : null, vehicle_id: null, position: null, status: "stock", installed_on: null, installed_km: null, added_on: p.date, expense_id,
    });
    await mountTire(store, { vehicleId: v.id, position, tireId: t.id, date: p.date, odo: p.odo, oldTo: f.old_to, by: p.by, source: p.source });
  }
}

/** Адмін: вибрав кілька коліс і замінив їх одразу. */
export async function replaceWheels(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const vehicles = await store.all("vehicles");
  const picked = pickedWheels(form, vehicles);
  const f = newTireFields(form);
  const date = str(form, "date") ?? todayKyiv();
  for (const [vid, positions] of picked) {
    const v = vehicles.find((x) => x.id === vid)!;
    const odo = (v.kind === "truck" ? num(form, "odometer_km") : null) ?? v.odometer_km;
    await mountNewTires(store, v, positions, f, { date, odo, by: admin.email, source: "admin", price: num(form, "price"), supplier: str(form, "supplier") });
  }
  done(str(form, "back") ?? `/fleet/${[...picked.keys()][0]}?tab=tires`);
}

/** Водій: замінив колеса в дорозі, надсилає адміну на погодження. */
export async function driverReplaceWheels(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const vehicles = await store.all("vehicles");
  const { ids } = unitsOfDriver(vehicles, me.driverId);
  const picked = pickedWheels(form, vehicles);
  for (const vid of picked.keys()) if (!ids.includes(vid)) fail("Можна замінити лише колеса своєї фури і причепа");
  const f = newTireFields(form);
  if (!f.brand) fail("Напишіть фірму нових шин");
  const photo = await saveReceipt(form, "photo");
  const odo = num(form, "odometer_km");
  const now = new Date().toISOString();
  let total = 0;
  for (const [vid, positions] of picked) {
    total += positions.length;
    const tr = await store.insert("tire_requests", {
      vehicle_id: vid, positions, brand: f.brand, size: f.size, year: f.year, is_new: f.is_new, km_before: f.km_before, tread_mm: f.tread_mm, old_to: f.old_to,
      odometer_km: vehicles.find((x) => x.id === vid)?.kind === "truck" ? odo : null, date: str(form, "date") ?? todayKyiv(), note: str(form, "note"), photo_path: photo,
      driver_id: me.driverId, status: "pending", created_at: now,
    });
    await postNotice(`tires:${tr.id}`);
  }
  void total;
  done("/me?sent=wheels");
}

/** Адмін погоджує чи відхиляє заміну коліс від водія. Погоджено — шини стають на машину. */
export async function decideTireRequest(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const r = (await store.all("tire_requests")).find((x) => x.id === id);
  if (!r) fail("Заявку не знайдено");
  if (r.status !== "pending") fail("Цю заявку вже розглянули");
  const back = str(form, "back") ?? "/payroll#approvals";
  if (str(form, "decision") !== "approve") {
    await store.update("tire_requests", id, { status: "rejected" });
    await closeNotice(`tires:${id}`, `✕ ${await deciderName(admin.email)}: відхилено`);
    await notifyDriver(r.driver_id, `✕ Заміну ${r.positions.length} кол. відхилено. Уточніть в адміна.`);
    return done(back);
  }
  const v = (await store.all("vehicles")).find((x) => x.id === r.vehicle_id);
  if (!v) fail("Машину не знайдено");
  const driver = (await store.all("drivers")).find((x) => x.id === r.driver_id);
  await mountNewTires(store, v, r.positions, { brand: r.brand, size: r.size, year: r.year, is_new: r.is_new, km_before: r.km_before ?? 0, tread_mm: r.tread_mm, old_to: r.old_to }, {
    date: r.date, odo: r.odometer_km ?? v.odometer_km, by: driver?.full_name ?? null, source: "driver",
  });
  if (r.odometer_km && v.kind === "truck" && (!v.odometer_km || r.odometer_km > v.odometer_km)) await store.update("vehicles", v.id, { odometer_km: r.odometer_km });
  await store.update("tire_requests", id, { status: "approved" });
  await closeNotice(`tires:${id}`, `✓ ${await deciderName(admin.email)}: погоджено, шини на схемі`);
  await notifyDriver(r.driver_id, `✓ Заміну ${r.positions.length} кол. погоджено, нові шини вже на схемі.`);
  done(back);
}

// ---------- склад шин і дисків ----------

/**
 * Додати на склад: шини, диски, колеса або запчастини. Можна кілька однакових одразу.
 * Гроші на машину не пишуться: витрата з'явиться на тій машині, куди поставите.
 */
export async function addStockItem(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const date = str(form, "date") ?? todayKyiv();
  const name = str(form, "name");
  const spec = str(form, "spec");
  const brand = str(form, "brand");
  if (!name) fail("Напишіть, що це: фільтр, фара, шина…");
  const chosen = str(form, "group");
  const group = chosen && chosen !== "auto" ? chosen : guessGroup([name, spec, brand].filter(Boolean).join(" "));
  const back = str(form, "back") ?? "/stock";
  const sep = back.includes("?") ? "&" : "?";
  const title = [name, spec, brand].filter(Boolean).join(" ");
  if (group === "Шини" || group === "Диски") {
    const f = stockFields(form);
    const qty = Math.min(20, Math.max(1, Math.round(num(form, "qty") ?? 1)));
    for (let i = 0; i < qty; i++)
      await store.insert("tires", {
        ...f, kind: group === "Диски" ? "rim" : f.kind === "wheel" ? "wheel" : "tire", brand: brand ?? f.brand, size: f.size ?? spec,
        vehicle_id: null, position: null, status: "stock", installed_on: null, installed_km: null, added_on: date,
      });
    done(`${back}${sep}added=${encodeURIComponent(`${title} · ${qty} шт`)}`);
  }
  const qty = Math.max(0, num(form, "qty") ?? 1);
  const price = num(form, "price");
  const min = num(form, "min_qty");
  await insertPart(store, {
    name, spec, brand, category: group, qty, unit: str(form, "unit") ?? "шт", price, supplier: str(form, "supplier"), notes: str(form, "notes"), added_on: date, inbox_id: null,
    min_qty: min && min > 0 ? min : null, price_history: price ? [{ date, price, qty, supplier: str(form, "supplier") }] : [],
  });
  done(`${back}${sep}added=${encodeURIComponent(`${title} · ${qty} ${str(form, "unit") ?? "шт"}`)}`);
}

/** Додати запчастину; якщо базу ще не оновили (немає мінімуму й історії цін) — без цих полів. */
async function insertPart(store: Awaited<ReturnType<typeof getStore>>, row: Partial<Part>) {
  try {
    return await store.insert("parts", row);
  } catch (e) {
    if (!/min_qty|price_history|column|schema cache/i.test(e instanceof Error ? e.message : "")) throw e;
    const { min_qty: _m, price_history: _h, ...rest } = row;
    return store.insert("parts", rest);
  }
}

/** Запчастина впала до мінімуму: сповіщення адмінам у Telegram (на сайті видно в «Сповіщеннях» і на складі). */
async function lowStockNotice(before: Part, qtyAfter: number) {
  const after = { ...before, qty: qtyAfter };
  if (isLow(before) || !isLow(after)) return;
  try {
    await notifyAdmins(`📦 <b>Склад закінчується</b>\n${tgEscape(lowStockText(after))}`);
  } catch {
    // без бота нічого страшного: на складі й у сповіщеннях це видно
  }
}

/** Докупили: кількість додається, ціна запам'ятовується, щоб порівняти з минулою покупкою. */
export async function restockPart(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const part = (await store.all("parts")).find((x) => x.id === req(form, "id"));
  if (!part) fail("Запчастину не знайдено");
  const qty = num(form, "qty");
  if (!qty || qty <= 0) fail("Скільки докупили?");
  const price = num(form, "price");
  const date = str(form, "date") ?? todayKyiv();
  const supplier = str(form, "supplier") ?? part.supplier;
  const brand = str(form, "brand") ?? part.brand ?? null;
  const history = [...(part.price_history ?? [])];
  // Перша покупка до появи історії: беремо стару ціну, щоб було з чим порівняти.
  if (!history.length && part.price) history.push({ date: part.added_on, price: Number(part.price), qty: 0, supplier: part.supplier });
  if (price) history.push({ date, price, qty, supplier });
  await needDb(store.update("parts", part.id, { qty: Math.round((Number(part.qty) + qty) * 1000) / 1000, ...(price ? { price } : {}), supplier, brand, price_history: history.slice(-12) }));
  done(str(form, "back") ?? "/stock");
}

/** Обов'язковий мінімум і дані запчастини (назва, фірма, ціна). */
export async function editPart(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const part = (await store.all("parts")).find((x) => x.id === req(form, "id"));
  if (!part) fail("Запчастину не знайдено");
  const min = num(form, "min_qty");
  const name = str(form, "name") ?? part.name;
  await needDb(store.update("parts", part.id, {
    name, spec: str(form, "spec"), brand: str(form, "brand"), category: str(form, "category") ?? part.category, unit: str(form, "unit") ?? part.unit,
    price: num(form, "price"), min_qty: min && min > 0 ? min : null,
  }));
  done(str(form, "back") ?? "/stock");
}

/** Заповнити склад типовим списком обов'язкових матеріалів: чого ще немає, додається з кількістю 0. */
export async function seedRequiredStock(form: FormData) {
  await requireAdmin();
  const store = await getOrgStore();
  const parts = await store.all("parts");
  const key = (n: string, s: string | null | undefined) => `${n} ${s ?? ""}`.toLowerCase().replace(/\s+/g, " ").trim();
  let added = 0;
  for (const r of DEFAULT_REQUIRED) {
    const same = parts.find((p) => key(p.name, p.spec) === key(r.name, r.spec));
    if (same) {
      if (same.min_qty == null) await needDb(store.update("parts", same.id, { min_qty: r.min_qty }));
      continue;
    }
    await needDb(store.insert("parts", { name: r.name, spec: r.spec, brand: null, category: r.category, qty: 0, unit: r.unit, price: null, supplier: null, notes: null, added_on: todayKyiv(), inbox_id: null, min_qty: r.min_qty, price_history: [] }));
    added++;
  }
  done(`${str(form, "back") ?? "/stock?view=min"}${(str(form, "back") ?? "?").includes("?") ? "&" : "?"}added=${encodeURIComponent(`типовий список · ${added} нових позицій`)}`);
}

/** Видати запчастину на фуру чи причіп: кількість на складі меншає, на машині з'являється витрата. */
export async function issuePart(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const part = (await store.all("parts")).find((x) => x.id === req(form, "id"));
  if (!part) fail("Запчастину не знайдено");
  const v = (await store.all("vehicles")).find((x) => x.id === req(form, "vehicle_id"));
  if (!v) fail("Виберіть машину");
  const qty = num(form, "qty") ?? 1;
  if (qty <= 0) fail("Вкажіть кількість");
  if (qty > part.qty) fail(`На складі лише ${part.qty} ${part.unit ?? "шт"}`);
  const date = str(form, "date") ?? todayKyiv();
  await store.update("parts", part.id, { qty: Math.round((part.qty - qty) * 1000) / 1000 });
  await lowStockNotice(part, Math.round((part.qty - qty) * 1000) / 1000);
  const label = `${[part.name, part.spec, part.brand].filter(Boolean).join(" ")} × ${qty}${part.unit && part.unit !== "шт" ? ` ${part.unit}` : ""}`;
  if (part.price) {
    await store.insert("expenses", {
      direction_id: v.direction_id, vehicle_id: v.id, driver_id: null, category: "parts", amount: Math.round(part.price * qty * 100) / 100, currency: "UAH", spent_on: date,
      description: `Зі складу: ${label}`, deduct_from_driver: false, source: "stock", no_document: !part.inbox_id, inbox_id: part.inbox_id ?? null, supplier: part.supplier,
    });
  }
  await log("vehicle", v.id, "expense", null, `зі складу: ${label}`);
  done(str(form, "back") ?? `/stock?issued=${encodeURIComponent(vehicleName(v))}`);
}

/** Запчастина: змінити кількість (докупили, перерахували) або прибрати запис. */
export async function updatePart(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const delta = num(form, "delta");
  if (str(form, "mode") === "delete") await store.remove("parts", id);
  else if (delta) {
    const p = (await store.all("parts")).find((x) => x.id === id);
    if (p) {
      const next = Math.max(0, Math.round((p.qty + delta) * 1000) / 1000);
      await store.update("parts", id, { qty: next });
      await lowStockNotice(p, next);
    }
  } else {
    const qty = num(form, "qty");
    if (qty == null || qty < 0) fail("Вкажіть кількість");
    const p = (await store.all("parts")).find((x) => x.id === id);
    await store.update("parts", id, { qty });
    if (p) await lowStockNotice(p, qty);
  }
  done(str(form, "back") ?? "/stock");
}

/** Поставити зі складу на машину: одразу записується на колесо, старе знімається. */
export async function installFromStock(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const [vehicleId, position] = req(form, "target").split(":");
  const v = (await store.all("vehicles")).find((x) => x.id === vehicleId);
  if (!v || !position) fail("Виберіть машину і колесо");
  await mountTire(store, {
    vehicleId, position, tireId: req(form, "id"), date: str(form, "date") ?? todayKyiv(), odo: num(form, "odometer_km") ?? v.odometer_km,
    oldTo: (str(form, "old_to") ?? "stock") as "stock" | "repair" | "scrapped", by: admin.email,
  });
  done(str(form, "back") ?? `/fleet/${vehicleId}?tab=tires&pos=${position}`);
}

/** «Викинули»: шина чи диск зникає зі складу (історія коліс лишається), запчастина — зовсім. */
export async function removeStockItem(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const t = (await store.all("tires")).find((x) => x.id === id);
  if (t) {
    if (t.status === "on") fail("Спершу зніміть з машини");
    const used = (await store.all("tire_events")).some((e) => e.tire_id === id);
    if (used) await store.update("tires", id, { status: "scrapped" });
    else await store.remove("tires", id);
  } else await store.remove("parts", id);
  done(str(form, "back") ?? "/stock");
}

/** Змінити дані шини чи диска на складі. */
export async function updateStockItem(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const f = stockFields(form);
  const status = str(form, "status");
  await store.update("tires", id, { ...f, ...(status === "stock" || status === "repair" ? { status } : {}) });
  done(str(form, "back") ?? "/stock");
}

/** Схема осей машини, напр. «1,2,1». */
export async function setTireLayout(form: FormData) {
  await requireAdmin();
  const id = req(form, "vehicle_id");
  const layout = (str(form, "layout") ?? "").split(/[,\s]+/).map(Number).filter((n) => n === 1 || n === 2);
  if (layout.length < 1 || layout.length > 5) fail("Вкажіть від 1 до 5 осей: 1 — одинарні колеса, 2 — спарені");
  await (await getStore()).update("vehicles", id, { tire_layout: layout });
  done(`/fleet/${id}?tab=tires`);
}

// ---------- Європа: рейси з CMR ----------

/** Новий міжнародний рейс. Фрахт одразу йде в дохід фури (у валюті рейсу). */
export async function createTrip(form: FormData) {
  await requireAdmin();
  const store = await getStore();
  const vehicleId = str(form, "vehicle_id");
  const v = vehicleId ? (await store.all("vehicles")).find((x) => x.id === vehicleId) : undefined;
  const cmr = await saveReceipt(form, "cmr");
  const freight = num(form, "freight");
  const km = num(form, "km");
  const trip = await store.insert("trips", {
    direction_id: "eu",
    vehicle_id: vehicleId,
    trailer_id: v?.trailer_id ?? null,
    driver_ids: v ? [v.current_driver_id, v.second_driver_id].filter((x): x is string => Boolean(x)) : [],
    client: str(form, "client"),
    cmr_number: str(form, "cmr_number"),
    cmr_path: cmr,
    load_place: str(form, "load_place"),
    unload_place: str(form, "unload_place"),
    countries: (str(form, "countries") ?? "").toUpperCase().split(/[\s,;–-]+/).filter((c) => /^[A-Z]{2}$/.test(c)),
    load_date: str(form, "load_date"),
    unload_date: str(form, "unload_date"),
    km,
    freight,
    currency: str(form, "currency") ?? "EUR",
    permit: str(form, "permit"),
    invoice_number: str(form, "invoice_number"),
    status: (str(form, "status") ?? "planned") as import("./types").TripStatus,
    notes: str(form, "notes"),
  });
  if (v && freight) {
    const to = trip.unload_date ?? trip.load_date ?? todayKyiv();
    await store.insert("income", {
      direction_id: "eu", vehicle_id: v.id, period_from: trip.load_date ?? to, period_to: to, km: km ?? 0, amount: freight,
      source: "trip", note: `Рейс ${trip.load_place ?? ""} → ${trip.unload_place ?? ""}${trip.cmr_number ? `, CMR ${trip.cmr_number}` : ""}`, trip_id: trip.id,
    });
  }
  done("/trips");
}

export async function setTripStatus(form: FormData) {
  await requireAdmin();
  const id = req(form, "id");
  const status = req(form, "status") as import("./types").TripStatus;
  await (await getStore()).update("trips", id, { status, ...(str(form, "invoice_number") ? { invoice_number: str(form, "invoice_number") } : {}) });
  done("/trips");
}

// ---------- проблеми з машинами ----------

/**
 * Поломка чи інша проблема. Водій — лише по своїй зчепці: фура, причіп або
 * «не знаю». Адмін — на будь-якій машині. Машина стає червоною, адмінам летить сповіщення.
 */
export async function reportProblem(form: FormData) {
  const role = await getRole();
  const store = await getStore();
  const vehicles = await store.all("vehicles");
  const text = req(form, "text");
  let scope = (str(form, "scope") ?? "truck") as "truck" | "trailer" | "set";
  if (!(scope in PROBLEM_SCOPE)) scope = "set";
  let truckId: string | null;
  let trailerId: string | null;
  if (role.role === "driver") {
    const mine = unitsOfDriver(vehicles, role.driverId);
    if (!mine.truck) fail("За вами не закріплено фуру. Зверніться до адміна.");
    truckId = mine.truck.id;
    trailerId = mine.trailer?.id ?? null;
    if (scope === "trailer" && !trailerId) scope = "truck";
  } else {
    const unit = vehicles.find((v) => v.id === req(form, "vehicle_id"));
    if (!unit) fail("Машину не знайдено");
    if (unit.kind === "trailer") {
      truckId = vehicles.find((v) => v.trailer_id === unit.id)?.id ?? null;
      trailerId = unit.id;
      if (scope === "truck") scope = "trailer";
    } else {
      truckId = unit.id;
      trailerId = unit.trailer_id;
      if (scope === "trailer" && !trailerId) scope = "truck";
    }
  }
  const photos: string[] = [];
  for (const f of form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0)) {
    const path = await store.uploadFile(`problems/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, "_")}`, f);
    if (path) photos.push(path);
  }
  const drive = str(form, "can_drive");
  const truck = vehicles.find((v) => v.id === truckId);
  const driverId = role.role === "driver" ? role.driverId : truck?.current_driver_id ?? null;
  const p = await store.insert("problems", {
    scope,
    vehicle_id: truckId,
    trailer_id: trailerId,
    driver_id: driverId,
    text,
    photos,
    can_drive: drive === "yes" ? true : drive === "no" ? false : null,
    status: "open",
    source: str(form, "source") === "check" ? "check" : role.role === "driver" ? "driver" : "admin",
    created_by: role.email,
    created_at: new Date().toISOString(),
    resolved_by: null,
    resolved_at: null,
    resolution: null,
  });
  await postNotice(`problem:${p.id}`);
  await log("vehicle", truckId ?? trailerId ?? "", "problem", null, `${PROBLEM_SCOPE[scope]}: ${text}`);
  done(str(form, "back") ?? (role.role === "driver" ? "/me?sent=problem" : `/fleet/${truckId ?? trailerId}#problems`));
}

/** «Проблема вирішена»: машина знову звичайна, водій отримує повідомлення. */
export async function resolveProblem(form: FormData) {
  const role = await getRole();
  const store = await getStore();
  const id = req(form, "id");
  const p = (await store.all("problems")).find((x) => x.id === id);
  if (!p) fail("Проблему не знайдено");
  if (role.role === "driver" && p.driver_id !== role.driverId) fail("Це не ваша проблема");
  if (p.status === "resolved") return done(str(form, "back") ?? "/");
  const resolution = str(form, "resolution");
  await store.update("problems", id, { status: "resolved", resolved_at: new Date().toISOString(), resolved_by: role.email ?? (role.role === "driver" ? "водій" : "адмін"), resolution });
  const vehicles = await store.all("vehicles");
  const name = vehicleName(vehicles.find((v) => v.id === (p.scope === "trailer" ? p.trailer_id : p.vehicle_id)));
  const msg = `✅ Проблема вирішена: ${tgEscape(name)} — ${tgEscape(p.text)}${resolution ? `\n${tgEscape(resolution)}` : ""}`;
  const driver = (await store.all("drivers")).find((x) => x.id === p.driver_id);
  if (role.role !== "driver") await notifyDriver(driver?.id, msg);
  await closeNotice(`problem:${id}`, `✓ Вирішено (${role.role === "driver" ? "водій" : await deciderName(role.email)})${resolution ? `: ${resolution}` : ""}`);
  await log("vehicle", p.vehicle_id ?? p.trailer_id ?? "", "problem", p.text, `вирішено${resolution ? `: ${resolution}` : ""}`);
  done(str(form, "back") ?? (role.role === "driver" ? "/me" : `/fleet/${p.vehicle_id ?? p.trailer_id}#problems`));
}

// ---------- км водія зі скріну ----------

/** Водій надсилає свої км за місяць зі скріном програми. Кожен водій — свій скрін. */
export async function driverKmReport(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const km = num(form, "km");
  if (!km || km <= 0) fail("Вкажіть кілометри");
  const shot = await saveReceipt(form, "screenshot");
  if (!shot) fail("Додайте скрін з програми, де видно ваші км");
  const from = str(form, "from");
  const to = str(form, "to");
  if (from && to && from > to) fail("Дата «з» пізніша за «по»");
  const month = (to ?? from ?? str(form, "month") ?? todayKyiv()).slice(0, 7);
  await assertOpen(`${month}-01`);
  const pay = str(form, "pay_method") === "card" ? "card" : "cash";
  const card = pay === "card" ? (str(form, "card_number") ?? "").replace(/\D/g, "") : null;
  const holder = pay === "card" ? str(form, "card_holder") : null;
  if (pay === "card" && (!card || card.length < 16)) fail("Вкажіть номер карти: 16 цифр");
  if (pay === "card" && !holder) fail("Вкажіть ПІБ власника карти");
  const mine = unitsOfDriver(await store.all("vehicles"), me.driverId);
  const driver = (await store.all("drivers")).find((x) => x.id === me.driverId);
  const npOffset = Boolean(driver && payTerms(driver, await payTemplates(store, orgOf(driver))).npOffset);
  const np = npOffset ? num(form, "np_paid") : null;
  if (npOffset && np == null) fail("Вкажіть, скільки Нова пошта виплатила вам сама (0, якщо нічого)");
  if (np != null && np < 0) fail("Сума від пошти не може бути від'ємною");
  const npShot = np ? await saveReceipt(form, "np_screenshot") : null;
  if (np && !npShot) fail("Додайте скрін виплати від пошти, щоб сума збігалась");
  const report = await store.insert("km_reports", {
    driver_id: me.driverId,
    vehicle_id: mine.truck?.id ?? null,
    month,
    km: Math.round(km),
    screenshot_path: shot,
    note: str(form, "note"),
    period_from: from,
    period_to: to,
    pay_method: pay,
    card_number: card,
    card_holder: holder,
    ...(np != null ? { np_paid: np, np_screenshot_path: npShot } : {}),
    status: "pending",
    created_at: new Date().toISOString(),
    decided_by: null,
    decided_at: null,
  });
  await store.update("drivers", me.driverId, { pay_method: pay, card_number: card, card_holder: holder });
  await postNotice(`km:${report.id}`);
  done("/me?sent=kmreport");
}

/** Адмін затверджує чи відхиляє км зі скріну. Можна виправити число. */
export async function decideKmReport(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const r = (await store.all("km_reports")).find((x) => x.id === id);
  if (!r) fail("Звіт не знайдено");
  await assertOpen(`${r.month}-01`);
  const ok = str(form, "decision") !== "reject";
  const km = num(form, "km") ?? r.km;
  const np = form.has("np_paid") ? num(form, "np_paid") ?? 0 : null;
  await store.update("km_reports", id, { status: ok ? "approved" : "rejected", km, ...(np != null && np !== Number(r.np_paid ?? 0) ? { np_paid: np } : {}), decided_by: admin.email, decided_at: new Date().toISOString() });
  await log("ledger", r.driver_id, "km_report", `${r.km} км`, ok ? `затверджено ${km} км за ${r.month}` : "відхилено");
  await closeNotice(`km:${id}`, `${ok ? "✓" : "✕"} ${await deciderName(admin.email)}: ${ok ? `затверджено ${km} км` : "відхилено"}`);
  await notifyDriver(r.driver_id, ok ? `✓ Ваші ${km.toLocaleString("uk-UA")} км затверджено, підуть у зарплату.` : `✕ Км (${r.km}) відхилено. Уточніть в адміна.`);
  done(str(form, "back") ?? "/payroll#approvals");
}

// ---------- перший вхід водія: «перевірте машину» ----------

/** Крок 1: водій підтверджує ПІБ і телефон (телефон можна виправити). */
export async function checkInData(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const x = (await store.all("drivers")).find((d) => d.id === me.driverId);
  if (!x) fail("Водія не знайдено");
  const phone = str(form, "phone");
  if (!phone || phone.replace(/\D/g, "").length < 9) fail("Вкажіть телефон повністю");
  if (phone !== x.phone) {
    await store.update("drivers", x.id, { phone });
    await log("driver", x.id, "phone", x.phone, phone);
  }
  done("/me?step=truck");
}

/** Крок 2: «Ваша машина BC 3031 + причіп?» Так — далі. Інша — адмін підтверджує. */
export async function checkInTruck(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  if (str(form, "answer") === "yes") {
    await store.update("drivers", me.driverId, { requested_vehicle_id: null });
    return done("/me?step=check");
  }
  const digits = (str(form, "plate") ?? "").replace(/\D/g, "");
  if (digits.length !== 4) fail("Напишіть 4 цифри номера фури");
  const trucks = await findTruckForDriver(digits);
  if (trucks.length !== 1) fail(trucks.length ? "Таких фур кілька, зверніться до адміна" : `Фуру з номером ${digits} не знайдено`);
  if (crewOf(trucks[0]).includes(me.driverId)) fail("Ви вже на цій фурі");
  await store.update("drivers", me.driverId, { requested_vehicle_id: trucks[0].id });
  await postNotice(`truck:${me.driverId}`);
  done("/me?step=wait");
}

/**
 * Водій пересідає на іншу фуру (змінний або перший вхід): адмін вирішує одним натиском.
 * place: free — на вільне місце, 0/1 — замість першого чи другого водія, reject — відмовити.
 */
export async function decideTruckRequest(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const x = (await store.all("drivers")).find((d) => d.id === id);
  // Старе повідомлення могло бути про іншу фуру: тоді на нову воно водія не поставить.
  if (!x?.requested_vehicle_id || !x.requested_vehicle_id.startsWith(req(form, "vehicle"))) fail("Цей запит уже не діє");
  const v = (await store.all("vehicles")).find((y) => y.id === x.requested_vehicle_id);
  if (!v) fail("Машину не знайдено");
  const place = str(form, "decision");
  const back = str(form, "back") ?? "/payroll#approvals";
  const who = await deciderName(admin.email);
  if (place === "reject") {
    await store.update("drivers", id, { requested_vehicle_id: null });
    await closeNotice(`truck:${id}`, `✕ ${who}: відхилено`);
    await notifyDriver(id, "✕ Адмін не підтвердив іншу фуру. За вами лишається попередня.");
    return done(back);
  }
  const slots: (string | null)[] = [v.current_driver_id, v.second_driver_id];
  const i = place === "0" ? 0 : place === "1" ? 1 : slots.indexOf(null);
  if (i < 0) fail("На фурі вже двоє водіїв: виберіть, замість кого");
  const replaced = slots[i];
  slots[i] = id;
  const f = new FormData();
  f.set("id", v.id);
  f.set("current_driver_id", slots[0] ?? "");
  f.set("second_driver_id", slots[1] ?? "");
  await closeNotice(`truck:${id}`, `✓ ${who}: ${vehicleName(v)} підтверджено`);
  await notifyDriver(id, `✓ Ви на фурі ${tgEscape(vehicleName(v))}. Огляньте машину і впишіть пробіг.`);
  if (replaced) await notifyDriver(replaced, `🔁 Фуру ${tgEscape(vehicleName(v))} прийняв ${tgEscape(x.full_name)}.`);
  // Останнім: updateCrew сам знімає запит і завершує дію.
  await updateCrew(f);
  done(back);
}

/** Крок 3: огляд машини. «Все ок» — далі, «Є проблема» — відкривається проблема. */
export async function checkInCheck(form: FormData) {
  await requireDriver();
  if (str(form, "answer") === "problem") return reportProblem(form);
  const checks = Object.keys(HANDOVER_CHECKS).filter((k) => form.get(`c_${k}`) === "on");
  done(`/me?step=km&ok=${checks.join(",")}`);
}

/** Крок 4: пробіг з фото. Записується прийом машини, водій бачить свою картку. */
export async function checkInFinish(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const { truck } = unitsOfDriver(await store.all("vehicles"), me.driverId);
  if (!truck) fail("За вами не закріплено фуру");
  const km = num(form, "odometer_km");
  if (km === null || (truck.odometer_km && km < truck.odometer_km - 50)) fail("Перевірте пробіг: він менший за попередній");
  const ok = new Set((str(form, "ok") ?? "").split(",").filter(Boolean));
  await store.update("vehicles", truck.id, { odometer_km: Math.round(km) });
  await log("vehicle", truck.id, "odometer_km", truck.odometer_km?.toString() ?? null, Math.round(km).toString());
  await store.insert("handovers", {
    vehicle_id: truck.id,
    trailer_id: truck.trailer_id,
    handed_on: todayKyiv(),
    from_driver_ids: [],
    to_driver_ids: [truck.current_driver_id, truck.second_driver_id].filter((x): x is string => Boolean(x)),
    odometer_km: Math.round(km),
    checklist: Object.fromEntries(Object.keys(HANDOVER_CHECKS).map((k) => [k, ok.has(k)])),
    notes: "Водій прийняв машину в кабінеті",
    media: [],
  });
  await store.update("drivers", me.driverId, { checked_in_at: new Date().toISOString(), requested_vehicle_id: null });
  done("/me?sent=checkin");
}

// ---------- водій: відпустка і передача машини ----------

/** Водій просить відпустку: з — по і причина. Адмін погоджує, тоді вона з'являється в календарі. */
export async function driverVacationRequest(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const from = req(form, "from");
  const to = req(form, "to");
  if (to < from) fail("Дата «по» раніша за «з»");
  if (from < todayKyiv()) fail("Відпустку можна попросити лише наперед");
  const driver = (await store.all("drivers")).find((x) => x.id === me.driverId);
  const vac = await store.insert("calendar_events", {
    kind: "vacation", title: "Відпустка", vehicle_id: null, driver_id: me.driverId, starts_on: from, ends_on: to,
    original_starts_on: null, done: false, notes: str(form, "reason"), status: "pending",
  });
  void driver;
  await postNotice(`vacation:${vac.id}`);
  done("/me?sent=vacation");
}

/** Адмін погоджує чи відмовляє у відпустці. */
export async function decideVacation(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const ok = str(form, "decision") === "approve";
  await store.update("calendar_events", id, { status: ok ? "approved" : "rejected" });
  const e = (await store.all("calendar_events")).find((x) => x.id === id);
  if (e?.driver_id) await log("driver", e.driver_id, "vacation", null, `${ok ? "погоджено" : "відмовлено"}: ${formatDate(e.starts_on)} – ${formatDate(e.ends_on)}`);
  await closeNotice(`vacation:${id}`, `${ok ? "✓" : "✕"} ${await deciderName(admin.email)}: ${ok ? "погоджено" : "відмовлено"}`);
  if (e) await notifyDriver(e.driver_id, `${ok ? "✓ Відпустку погоджено" : "✕ У відпустці відмовлено"}: ${formatDate(e.starts_on)} – ${formatDate(e.ends_on)}`);
  done(str(form, "back") ?? "/calendar");
}

/**
 * Водій передає машину: кому, коли, пробіг (лише цифра), огляд.
 * Екіпаж зміниться, коли адмін підтвердить.
 */
export async function driverHandover(form: FormData) {
  const me = await requireDriver();
  const store = await getStore();
  const vehicles = await store.all("vehicles");
  const { truck } = unitsOfDriver(vehicles, me.driverId);
  if (!truck) fail("За вами не закріплено фуру");
  const km = num(form, "odometer_km");
  if (km === null) fail("Впишіть пробіг цифрами");
  if (truck.odometer_km && km < truck.odometer_km - 50) fail("Перевірте пробіг: він менший за попередній");
  const to = str(form, "to_driver_id");
  const checklist = Object.fromEntries(Object.keys(HANDOVER_CHECKS).map((k) => [k, form.get(`check_${k}`) === "on"]));
  const ho = await store.insert("handovers", {
    vehicle_id: truck.id,
    trailer_id: truck.trailer_id,
    handed_on: str(form, "date") ?? todayKyiv(),
    from_driver_ids: [me.driverId],
    to_driver_ids: to ? [to] : [],
    odometer_km: Math.round(km),
    checklist,
    notes: str(form, "notes"),
    media: [],
    status: "pending",
    requested_by: me.driverId,
  });
  const drivers = await store.all("drivers");
  const name = (id: string | null) => drivers.find((x) => x.id === id)?.full_name;
  void name;
  await postNotice(`handover:${ho.id}`);
  done("/me?sent=handover");
}

/** Адмін підтверджує передачу від водія: міняється екіпаж і пробіг. */
export async function decideHandover(form: FormData) {
  const admin = await requireAdmin();
  const store = await getStore();
  const id = req(form, "id");
  const h = (await store.all("handovers")).find((x) => x.id === id);
  if (!h) fail("Передачу не знайдено");
  if (str(form, "decision") !== "approve") {
    await store.update("handovers", id, { status: "rejected" });
    await closeNotice(`handover:${id}`, `✕ ${await deciderName(admin.email)}: відхилено`);
    for (const x of h.from_driver_ids) await notifyDriver(x, "✕ Передачу машини відхилено. Уточніть в адміна.");
    return done(str(form, "back") ?? "/alerts");
  }
  await store.update("handovers", id, { status: "done" });
  await closeNotice(`handover:${id}`, `✓ ${await deciderName(admin.email)}: передачу підтверджено`);
  for (const x of [...h.from_driver_ids, ...h.to_driver_ids]) await notifyDriver(x, `✓ Передачу машини підтверджено.`);
  const v = (await store.all("vehicles")).find((x) => x.id === h.vehicle_id);
  if (!v) fail("Машину не знайдено");
  const leaving = new Set(h.from_driver_ids);
  const stay = crewOf(v).filter((x) => !leaving.has(x));
  const crew = [...stay, ...h.to_driver_ids].slice(0, 2);
  const f = new FormData();
  f.set("id", v.id);
  f.set("noted", "1");
  f.set("current_driver_id", crew[0] ?? "");
  f.set("second_driver_id", crew[1] ?? "");
  if (h.odometer_km) f.set("odometer_km", String(h.odometer_km));
  await updateCrew(f);
  done(str(form, "back") ?? `/fleet/${v.id}?tab=handovers`);
}
