import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { demoView, supabaseConfigured } from "./store";

/**
 * Паролі, які видає головний адмін, щоб він міг нагадати їх людині.
 * У базі лежать лише зашифрованими, а ключ — на сервері; таблиця закрита для
 * всіх, крім сервера. Викликати тільки після requireHead().
 */
const demo = ((globalThis as unknown as { __ktPasswords?: Map<string, string> }).__ktPasswords ??= new Map());

const WORDS = "kalyna dnipro karpaty sonce veselka zirka lypa vyshnia malyna horikh sokil lelechka bereza richka doroha koleso tuman hrim iskra yabluko sosna lisok more step kamin medvid zubr jaguar kompas motor bukva strila parus mayak khvylia vulkan almaz burshtyn topaz orbita kometa raketa promin svitlo vohnyk kavun harbuz slyva hrusha malva barvinok romashka voloshka pshenytsia mlyn mist fortetsia zamok".split(" ");

/** Простий для диктування: «kalyna-sokil-4827». */
export function makePassword() {
  const w = () => WORDS[randomInt(WORDS.length)];
  return `${w()}-${w()}-${randomInt(1000, 10000)}`;
}

const key = () => createHash("sha256").update(`kt-logins:${process.env.SUPABASE_SERVICE_ROLE_KEY}`).digest();

export function seal(text: string, k = key()) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function unseal(secret: string, k = key()): string | null {
  try {
    const b = Buffer.from(secret, "base64");
    const d = createDecipheriv("aes-256-gcm", k, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null; // ключ сервера змінили: пароль треба видати новий
  }
}

/** Чи працюємо зі справжніми входами (не демо). */
export const realLogins = async () => supabaseConfigured() && !(await demoView());

export function serviceClient() {
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!k) throw new Error("Немає SUPABASE_SERVICE_ROLE_KEY у налаштуваннях хостингу");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, k, { auth: { persistSession: false } });
}

/** Для кого пароль збережено. Кидає помилку, якщо таблиці ще немає. */
export async function knownPasswords(): Promise<Set<string>> {
  if (!(await realLogins())) return new Set(demo.keys());
  const { data, error } = await serviceClient().from("access_logins").select("email");
  if (error) throw new Error(`access_logins: ${error.message}`);
  return new Set(data.map((r) => r.email as string));
}

export async function savePassword(email: string, password: string) {
  if (!(await realLogins())) return void demo.set(email, password);
  const { error } = await serviceClient().from("access_logins").upsert({ email, secret: seal(password), updated_at: new Date().toISOString() });
  if (error) throw new Error(`access_logins: ${error.message}`);
}

export async function readPassword(email: string): Promise<string | null> {
  if (!(await realLogins())) return demo.get(email) ?? null;
  const { data } = await serviceClient().from("access_logins").select("secret").eq("email", email).maybeSingle();
  return data ? unseal(data.secret as string) : null;
}

export async function forgetPassword(email: string) {
  if (!(await realLogins())) return void demo.delete(email);
  await serviceClient().from("access_logins").delete().eq("email", email);
}

/** Усі збережені паролі: пошта → пароль (null, якщо не розшифрувався). */
export async function readPasswords(): Promise<Map<string, string | null>> {
  if (!(await realLogins())) return new Map(demo);
  const { data, error } = await serviceClient().from("access_logins").select("email, secret");
  if (error) throw new Error(`access_logins: ${error.message}`);
  const k = key();
  return new Map(data.map((r) => [r.email as string, unseal(r.secret as string, k)]));
}
