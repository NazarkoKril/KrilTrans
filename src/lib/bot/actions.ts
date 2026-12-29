"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin, requireMain } from "../session";
import { getOrgStore, sandboxStore, supabaseConfigured, type Store } from "../store";
import { runInBot, type BotCall } from "./context";
import { handleUpdate, type TgUpdate } from "./handler";
import { connectWebhook } from "./setup";

const back = (q = "") => {
  revalidatePath("/telegram");
  redirect(`/telegram${q}`);
};

/** Одноразовий код, щоб адмін прив'язав свій Telegram: «/start КОД». */
export async function createAdminCode(form: FormData) {
  const admin = await requireAdmin();
  const name = String(form.get("name") ?? "").trim() || admin.email?.split("@")[0] || "Адмін";
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => alphabet[b % alphabet.length]).join("");
  await (await getOrgStore()).insert("tg_links", {
    role: "admin", code, chat_id: null, tg_user_id: null, tg_username: null, driver_id: null, name, email: admin.email, active: true, created_at: new Date().toISOString(), linked_at: null,
  });
  back(`?code=${code}`);
}

/** Вимкнути чи ввімкнути людину в боті. Звільнений водій одразу перестає бути почутим. */
export async function toggleLink(form: FormData) {
  await requireAdmin();
  const store = await getOrgStore();
  const id = String(form.get("id"));
  const l = (await store.all("tg_links")).find((x) => x.id === id);
  if (l) {
    await store.update("tg_links", id, { active: !l.active });
    if (l.driver_id && l.active) await store.update("drivers", l.driver_id, { telegram_chat_id: null });
  }
  back();
}

/** Видалити людину з бота назовсім (наприклад, зайвий код). */
export async function deleteLink(form: FormData) {
  await requireAdmin();
  const store = await getOrgStore();
  const id = String(form.get("id"));
  const l = (await store.all("tg_links")).find((x) => x.id === id);
  if (l) {
    if (l.driver_id) await store.update("drivers", l.driver_id, { telegram_chat_id: null });
    await store.remove("tg_links", id);
  }
  back();
}

/** Під'єднати бота до програми (webhook). */
export async function connectBot() {
  await requireMain();
  const err = await connectWebhook();
  back(err ? `?err=${encodeURIComponent(err)}` : "?connected=1");
}

// ---------- перевірка бота прямо в програмі ----------

const g = globalThis as unknown as { __ktBotSandbox?: Store; __ktBotMsg?: number };

/**
 * Пісочниця для перевірки: у демо — ті самі демо-дані (результат видно в програмі),
 * а з справжньою базою — окрема копія демо-даних, щоб нічого не записати насправді.
 */
function simStore(reset = false): Store | undefined {
  if (!supabaseConfigured()) return undefined;
  if (reset || !g.__ktBotSandbox) g.__ktBotSandbox = sandboxStore();
  return g.__ktBotSandbox;
}

export type SimInput = { chat: string; name: string; text?: string; data?: string; messageId?: number; photo?: boolean; contact?: string; reset?: boolean };

/** Надіслати боту повідомлення від імені когось і повернути, що бот відповів (усім чатам). */
export async function simulateBot(input: SimInput): Promise<BotCall[]> {
  await requireMain();
  const store = simStore(input.reset);
  const outbox: BotCall[] = [];
  const from = { id: Number(input.chat.replace(/\D/g, "")) || 1, first_name: input.name };
  const chat = { id: Number(input.chat) || from.id };
  g.__ktBotMsg = (g.__ktBotMsg ?? 1000) + 1;
  const message = {
    message_id: g.__ktBotMsg,
    chat,
    from,
    ...(input.text != null ? { text: input.text } : {}),
    ...(input.photo ? { photo: [{ file_id: `sim-photo-${g.__ktBotMsg}`, width: 800 }], caption: input.text } : {}),
    ...(input.contact ? { contact: { phone_number: input.contact, user_id: from.id, first_name: input.name } } : {}),
  };
  const update: TgUpdate = input.data
    ? { callback_query: { id: `cb-${g.__ktBotMsg}`, from, data: input.data, message: { message_id: input.messageId ?? 0, chat } } }
    : { message };
  await runInBot({ actor: null, outbox, store }, () => handleUpdate(update));
  return outbox;
}
