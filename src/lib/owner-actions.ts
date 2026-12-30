"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireHead, requireMain, saveOrg } from "./session";
import { forgetPassword, knownPasswords, makePassword, readPassword, readPasswords, realLogins, savePassword, serviceClient } from "./passwords";
import { baseStore, getStore } from "./store";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};
function fail(message: string): never {
  redirect(`/oops?m=${encodeURIComponent(message)}`);
}
function done(path: string): never {
  revalidatePath("/", "layout");
  redirect(path);
}

/** Поки базу не оновили, показуємо, що саме зробити, а не технічну помилку. */
async function db<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (/column|relation|does not exist|schema cache|move_vehicle\(/i.test(m)) fail("Спершу оновіть базу: Supabase → SQL Editor → вставте файл 0013_owner_options_guest_driver.sql → Run");
    if (/duplicate|unique/i.test(m)) fail("Така пошта вже має доступ");
    throw e;
  }
}

/** Новий власник або зміна назви. «Партнер» отримує окремий кабінет. */
export async function saveOwner(form: FormData) {
  await requireMain();
  const store = await getStore();
  const name = str(form, "name") ?? fail("Напишіть ім'я власника");
  const id = str(form, "id");
  const note = str(form, "note");
  const all = await db(store.all("owners"));
  if (id) await store.update("owners", id, { name, note });
  else await db(store.insert("owners", { name, note, kind: form.get("kind") === "partner" ? "partner" : "own", ...(form.get("kind") === "partner" ? shareOf(form) : {}), sort: Math.max(0, ...all.map((o) => o.sort)) + 1 }));
  done("/profile#owners");
}

const shareOf = (form: FormData) => {
  const on = (k: string) => form.get(k) === "on";
  return { shared: on("shared"), share_gps: on("share_gps"), share_money: on("share_money"), share_pay: on("share_pay") };
};

/** Галочки власника: що з його кабінету показувати в нашій фірмі. */
export async function shareOwner(form: FormData) {
  await requireMain();
  await db((await getStore()).update("owners", str(form, "id") ?? fail("Немає власника"), shareOf(form)));
  done("/profile#owners");
}

/** Прибрати власника, за яким нічого не записано. */
export async function deleteOwner(form: FormData) {
  await requireMain();
  const store = await baseStore();
  const id = str(form, "id") ?? fail("Немає власника");
  const [vehicles, drivers, expenses, users] = await Promise.all([store.all("vehicles"), store.all("drivers"), store.all("expenses"), db(store.all("partner_users"))]);
  if (vehicles.some((v) => v.owner_id === id)) fail("За цим власником ще є машини. Спершу перенесіть їх іншому.");
  if (users.some((u) => u.owner_id === id)) fail("У цього партнера є доступ. Спершу заберіть його.");
  if ([...drivers, ...expenses].some((r) => (r as { org_id?: string }).org_id === id)) fail("У кабінеті цього партнера ще є водії або витрати, тому видалити його не можна.");
  await store.remove("owners", id);
  done("/profile#owners");
}

/** Перенести одну чи кілька машин іншому власнику. Між кабінетами разом з нею йдуть документи, шини й відкриті проблеми. */
export async function moveVehicle(form: FormData) {
  await requireMain();
  const store = await getStore();
  const ids = form.getAll("vehicle_id").filter((x): x is string => typeof x === "string" && x !== "");
  if (!ids.length) fail("Позначте, які машини перенести");
  const owner = str(form, "owner_id") ?? fail("Виберіть, кому перенести");
  // Що переносимо: весь комплект, лише фуру чи лише причіп.
  const what = str(form, "what") ?? "kit";
  if (what === "trailer") {
    const all = await (await baseStore()).all("vehicles");
    const trailers = ids.map((x) => all.find((v) => v.id === x)).map((v) => (v?.kind === "truck" ? v.trailer_id : v?.id)).filter((x): x is string => Boolean(x));
    if (!trailers.length) fail("На позначених фурах немає причепів");
    ids.splice(0, ids.length, ...trailers);
  }
  await returnGuests(ids, owner);
  for (const vehicle of ids)
    await db(store.moveVehicle({ vehicle, owner, trailer: what === "kit", drivers: form.get("drivers") === "on", history: form.get("history") === "on" }));
  // Якщо фуру віддали власнику, якого в себе не показуємо, її сторінки в нас уже немає.
  const back = str(form, "back");
  const visible = (await store.all("vehicles")).some((v) => v.id === ids[0]);
  done(back && visible ? back : "/profile#owners");
}

/** Другі картки наших водіїв живуть лише в кабінеті партнера: з фурою вони звідти не переїжджають. */
async function returnGuests(vehicles: string[], owner: string) {
  const store = await baseStore();
  const [all, drivers] = await Promise.all([store.all("vehicles"), store.all("drivers")]);
  const guest = (id: string | null) => drivers.some((d) => d.id === id && d.linked_driver_id);
  for (const v of all.filter((x) => vehicles.includes(x.id) && x.owner_id !== owner)) {
    const patch = { ...(guest(v.current_driver_id) ? { current_driver_id: null } : {}), ...(guest(v.second_driver_id) ? { second_driver_id: null } : {}) };
    if (Object.keys(patch).length) await store.update("vehicles", v.id, patch);
  }
}

/** Дозволити GPS для машини, яку партнер додав сам. */
export async function allowGps(form: FormData) {
  await requireMain();
  await db((await getStore()).update("vehicles", str(form, "gps_vehicle") ?? fail("Виберіть машину"), { gps_ok: true }));
  done("/profile#owners");
}

/** Відкрити кабінет партнера (бачити програму так, як він) або повернутися до своєї фірми. */
export async function openOrg(form: FormData) {
  await requireMain();
  await saveOrg(str(form, "org") ?? "main");
  done(str(form, "back") ?? "/");
}

export type IssuedLogin = { name: string; email: string; password: string };

const cleanEmail = (v: string | null) => {
  const email = (v ?? "").toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Перевірте пошту");
  return email;
};

/** Хто з якою поштою входить: адміни, партнери, водії всіх кабінетів. */
async function whoHas() {
  const store = await baseStore();
  const [admins, partners, drivers] = await Promise.all([store.all("app_admins"), db(store.all("partner_users")), store.all("drivers")]);
  return { store, admins, partners, drivers };
}

/**
 * Дати доступ: пошта + роль. Водія чи власника, якого ще немає, створює тут же,
 * пароль придумує програма. Повертає логін і пароль, щоб передати людині.
 */
export async function giveAccess(_: IssuedLogin | null, form: FormData): Promise<IssuedLogin | null> {
  await requireHead();
  const role = str(form, "role");
  const email = cleanEmail(str(form, "email"));
  const { store, admins, partners, drivers } = await whoHas();
  const owners = await db(store.all("owners"));
  const isPartner = (id: string | null) => owners.some((o) => o.id === id && o.kind === "partner");
  const driver = role === "driver" ? drivers.find((x) => x.id === str(form, "driver_id")) : undefined;
  const owner = role === "partner" ? owners.find((o) => o.id === str(form, "owner_id") && o.kind === "partner") : undefined;
  if (!ROLES.has(role ?? "")) fail("Виберіть, хто це");
  if ([...partners, ...admins].some((x) => x.email.toLowerCase() === email) || drivers.some((x) => x.id !== driver?.id && x.email?.toLowerCase() === email))
    fail("Ця пошта вже має доступ. Пароль для неї — у списку «Хто має доступ».");
  const name = driver?.full_name ?? str(form, "name") ?? owner?.name ?? fail("Напишіть ім'я");
  const password = makePassword();
  await db(knownPasswords()); // таблиця паролів є? Інакше вхід створили б, а пароль загубили
  await setLogin(email, password);
  if (role === "driver") {
    const org = str(form, "org_id");
    if (driver) {
      if (driver.email && driver.email.toLowerCase() !== email) await forgetPassword(driver.email.toLowerCase());
      await store.update("drivers", driver.id, { email });
    } else
      await store.insert("drivers", {
        full_name: name, phone: str(form, "phone"), email, telegram_chat_id: null, direction_id: "np", status: "working", pay_note: null, notes: null,
        ...(isPartner(org) ? { org_id: org! } : {}),
      });
  } else if (role === "partner") {
    const o = owner ?? (await db(store.insert("owners", { name, note: null, kind: "partner", ...shareOf(form), sort: Math.max(0, ...owners.map((x) => x.sort)) + 1 })));
    await db(store.insert("partner_users", { email, name, owner_id: o.id }));
  } else await db(store.insert("app_admins", { email, name, is_head: false }));
  revalidatePath("/", "layout");
  return { name, email, password };
}
const ROLES = new Set<string>(["driver", "partner", "admin"]);

/** Чи може головний адмін бачити й міняти пароль цієї пошти (свій пароль сюди не входить). */
async function managed(raw: string) {
  const email = cleanEmail(raw);
  const { admins, partners, drivers } = await whoHas();
  const p = admins.find((x) => x.email.toLowerCase() === email && !x.is_head) ?? partners.find((x) => x.email.toLowerCase() === email);
  const d = drivers.find((x) => x.email?.toLowerCase() === email);
  if (admins.some((x) => x.is_head && x.email.toLowerCase() === email) || (!p && !d)) fail("У цієї пошти немає доступу");
  return { email, name: p?.name ?? d?.full_name ?? email };
}

/** Нагадати пароль. */
export async function showPassword(raw: string): Promise<IssuedLogin | null> {
  await requireHead();
  const who = await managed(raw);
  const password = await readPassword(who.email);
  return password ? { ...who, password } : null;
}

/** Паролі всіх, хто має доступ, для списку «Логіни й паролі» у профілі. Свій пароль головного адміна сюди не входить. */
export async function allPasswords(): Promise<Record<string, string>> {
  await requireHead();
  const [{ admins, partners, drivers }, saved] = await Promise.all([whoHas(), db(readPasswords())]);
  const people = [...admins.filter((a) => !a.is_head), ...partners, ...drivers].flatMap((x) => (x.email ? [x.email.toLowerCase()] : []));
  return Object.fromEntries(people.flatMap((e) => (saved.get(e) ? [[e, saved.get(e)!]] : [])));
}

/** Новий пароль замість забутого. */
export async function newPassword(raw: string): Promise<IssuedLogin | null> {
  await requireHead();
  const who = await managed(raw);
  await db(knownPasswords());
  const password = makePassword();
  await setLogin(who.email, password);
  revalidatePath("/", "layout");
  return { ...who, password };
}

/** Акаунт для входу з цим паролем. Якщо він уже є — ставимо новий пароль. Пароль запам'ятовуємо зашифрованим. */
async function setLogin(email: string, password: string) {
  if (await realLogins()) {
    const { auth } = serviceClient();
    const { error } = await auth.admin.createUser({ email, password, email_confirm: true });
    if (error) {
      if (!/already|exists|registered/i.test(error.message)) fail(`Вхід не створено: ${error.message}`);
      const { data } = await auth.admin.listUsers({ perPage: 1000 });
      const user = data.users.find((u) => u.email?.toLowerCase() === email) ?? fail("Вхід з цією поштою вже є, але змінити його не вдалося");
      const r = await auth.admin.updateUserById(user.id, { password, email_confirm: true });
      if (r.error) fail(`Пароль не змінено: ${r.error.message}`);
    }
  }
  await db(savePassword(email, password));
}

/** Забрати доступ: людина одразу перестає щось бачити. Дані лишаються. */
export async function revokeAccess(form: FormData) {
  await requireHead();
  const id = str(form, "id") ?? fail("Немає доступу");
  const { store, admins, partners, drivers } = await whoHas();
  const type = form.get("type");
  const row = type === "admin" ? admins.find((a) => a.id === id) : type === "driver" ? drivers.find((x) => x.id === id) : partners.find((p) => p.id === id);
  if (!row) fail("Доступ уже забрано");
  if ("is_head" in row && row.is_head) fail("Головного адміна прибрати не можна");
  if (type === "driver") await store.update("drivers", id, { email: null });
  else await store.remove(type === "admin" ? "app_admins" : "partner_users", id);
  if (row.email) await forgetPassword(row.email.toLowerCase());
  done("/profile#access");
}
