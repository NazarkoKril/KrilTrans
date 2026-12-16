import "server-only";
import { adminChats } from "./bot/notify";
import { esc, send } from "./bot/tg";

/** Надіслати повідомлення в Telegram. Повертає false, якщо бот не налаштований або сталася помилка. */
export async function sendTelegram(chatId: string, text: string): Promise<boolean> {
  return Boolean(await send(chatId, text));
}

/** Кому надсилати нагадування: адміни, прив'язані до бота, і ID чатів з налаштувань. */
export async function ownerChatIds(): Promise<string[]> {
  return adminChats();
}

/**
 * Сповістити обох адмінів. Якщо бот ще не налаштований — тихо нічого не робить:
 * у програмі те саме видно в дзвіночку.
 */
export async function notifyAdmins(text: string) {
  await Promise.all((await adminChats()).map((id) => send(id, text).catch(() => null)));
}

/** Екранування для HTML-повідомлень Telegram. */
export const tgEscape = esc;
