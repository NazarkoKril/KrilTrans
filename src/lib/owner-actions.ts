"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireHead, requireMain, saveOrg } from "./session";
import { getStore, supabaseConfigured } from "./store";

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
    if (/column|relation|does not exist|schema cache|move_vehicle\(/i.test(m)) fail("Спершу оновіть базу: Supabase → SQL Editor → вставте файл 0011_partners_owners.sql → Run");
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
  else await store.insert("owners", { name, note, kind: form.get("kind") === "partner" ? "partner" : "own", sort: Math.max(0, ...all.map((o) => o.sort)) + 1 });
  done("/profile#owners");
}

/** Прибрати власника, за яким нічого не записано. */
export async function deleteOwner(form: FormData) {
  await requireMain();
  const store = await getStore();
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
  for (const vehicle of ids)
    await db(store.moveVehicle({ vehicle, owner, trailer: form.get("trailer") === "on", drivers: form.get("drivers") === "on", history: form.get("history") === "on" }));
  done(str(form, "back") ?? "/profile#owners");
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

/** Дати доступ: партнеру — до його кабінету, адміну — до всього. Вхід з паролем створюється тут же. */
export async function grantAccess(form: FormData) {
  await requireHead();
  const store = await getStore();
  const email = (str(form, "email") ?? "").toLowerCase();
  const name = str(form, "name") ?? fail("Напишіть ім'я");
  const password = str(form, "password") ?? "";
  const ownerId = str(form, "owner_id") ?? fail("Виберіть, до чого дати доступ");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Перевірте пошту");
  if (password.length < 8) fail("Пароль має бути не коротший за 8 символів");
  const [owners, partners, admins, drivers] = await Promise.all([db(store.all("owners")), db(store.all("partner_users")), store.all("app_admins"), store.all("drivers")]);
  const asAdmin = ownerId === "admin";
  if (!asAdmin && !owners.some((o) => o.id === ownerId && o.kind === "partner")) fail("Партнера не знайдено");
  if ([...partners, ...admins].some((x) => x.email.toLowerCase() === email)) fail("Ця пошта вже має доступ");
  if (drivers.some((x) => x.email?.toLowerCase() === email)) fail("Ця пошта записана у водія. Для партнера потрібна інша.");
  await createLogin(email, password);
  if (asAdmin) await db(store.insert("app_admins", { email, name, is_head: false }));
  else await db(store.insert("partner_users", { email, name, owner_id: ownerId }));
  done("/profile?granted=1#access");
}

/** Акаунт для входу. Якщо він лишився з минулого разу — ставимо новий пароль. */
async function createLogin(email: string, password: string) {
  if (!supabaseConfigured()) return;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) fail("Немає SUPABASE_SERVICE_ROLE_KEY у налаштуваннях хостингу");
  const { createClient } = await import("@supabase/supabase-js");
  const { auth } = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false } });
  const { error } = await auth.admin.createUser({ email, password, email_confirm: true });
  if (!error) return;
  if (!/already|exists|registered/i.test(error.message)) fail(`Вхід не створено: ${error.message}`);
  const { data } = await auth.admin.listUsers({ perPage: 1000 });
  const user = data.users.find((u) => u.email?.toLowerCase() === email) ?? fail("Вхід з цією поштою вже є, але змінити його не вдалося");
  const r = await auth.admin.updateUserById(user.id, { password, email_confirm: true });
  if (r.error) fail(`Пароль не змінено: ${r.error.message}`);
}

/** Забрати доступ: людина одразу перестає щось бачити. Дані лишаються. */
export async function revokeAccess(form: FormData) {
  await requireHead();
  const store = await getStore();
  const id = str(form, "id") ?? fail("Немає доступу");
  if (form.get("type") === "admin") {
    if ((await store.all("app_admins")).find((a) => a.id === id)?.is_head) fail("Головного адміна прибрати не можна");
    await store.remove("app_admins", id);
  } else await store.remove("partner_users", id);
  done("/profile#access");
}
