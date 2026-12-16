import "server-only";
import { botContext } from "./context";

/** Кнопка під повідомленням: дія (data) або посилання (url). */
export type InlineButton = { text: string; data?: string; url?: string };
export type Keyboard = InlineButton[][];

export interface SendOptions {
  /** Кнопки під повідомленням. */
  buttons?: Keyboard;
  /** Постійне меню внизу екрана (звичайні кнопки). */
  menu?: string[][];
  /** Прибрати меню (наприклад, на час кроків). */
  removeMenu?: boolean;
  /** Кнопка «Поділитися номером». */
  askContact?: string;
}

const inline = (k: Keyboard) => ({
  inline_keyboard: k.map((row) => row.map((b) => (b.url ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data ?? "noop" }))),
});

function markup(o: SendOptions) {
  if (o.buttons) return inline(o.buttons);
  if (o.askContact) return { keyboard: [[{ text: o.askContact, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };
  if (o.menu) return { keyboard: o.menu.map((r) => r.map((text) => ({ text }))), resize_keyboard: true, is_persistent: true };
  if (o.removeMenu) return { remove_keyboard: true };
  return undefined;
}

/**
 * Виклик Bot API. У пісочниці (перевірка в програмі) нічого не йде в мережу:
 * виклик записується, а відповідь імітується.
 */
export async function tgCall<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T | null> {
  const box = botContext()?.outbox;
  if (box) {
    const g = globalThis as unknown as { __ktBotMsg?: number };
    g.__ktBotMsg = (g.__ktBotMsg ?? 1000) + 1;
    box.push({ method, payload, id: g.__ktBotMsg });
    return { message_id: g.__ktBotMsg, chat: { id: payload.chat_id } } as T;
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!json.ok) console.error(`telegram ${method}: ${json.description}`);
    return json.ok ? (json.result ?? null) : null;
  } catch (e) {
    console.error(`telegram ${method}`, e);
    return null;
  }
}

export async function send(chatId: string | number, text: string, o: SendOptions = {}) {
  return tgCall<{ message_id: number }>("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: markup(o),
  });
}

export async function sendPhoto(chatId: string | number, photo: string, caption: string, o: SendOptions = {}) {
  return tgCall<{ message_id: number }>("sendPhoto", { chat_id: chatId, photo, caption, parse_mode: "HTML", reply_markup: markup(o) });
}

/** Замінити текст і кнопки вже надісланого повідомлення (рішення ухвалено). */
export async function editMessage(chatId: string | number, messageId: number, text: string, buttons?: Keyboard, photo = false) {
  return tgCall(photo ? "editMessageCaption" : "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    ...(photo ? { caption: text } : { text, disable_web_page_preview: true }),
    parse_mode: "HTML",
    reply_markup: buttons ? inline(buttons) : { inline_keyboard: [] },
  });
}

export async function answerCallback(id: string, text?: string) {
  return tgCall("answerCallbackQuery", { callback_query_id: id, text });
}

/** Завантажити фото чи файл, надісланий боту, щоб зберегти його в програмі. */
export async function downloadFile(fileId: string, name: string, type: string): Promise<File | null> {
  if (botContext()?.outbox) {
    // пісочниця: маленька картинка замість справжнього фото
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0));
    return new File([png], name.replace(/\.\w+$/, ".png"), { type: "image/png" });
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const info = await tgCall<{ file_path?: string }>("getFile", { file_id: fileId });
  if (!info?.file_path) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${info.file_path}`);
  if (!res.ok) return null;
  const ext = info.file_path.split(".").pop();
  return new File([await res.arrayBuffer()], ext && !name.includes(".") ? `${name}.${ext}` : name, { type });
}

/** Екранування для HTML-повідомлень Telegram. */
export const esc = (s: string | null | undefined) => (s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
