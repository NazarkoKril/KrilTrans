import "server-only";
import { createHash } from "node:crypto";
import { tgCall } from "./tg";

/** Секрет, яким Telegram підписує запити до нашого webhook. */
export function webhookSecret() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (process.env.TELEGRAM_WEBHOOK_SECRET) return process.env.TELEGRAM_WEBHOOK_SECRET;
  return token ? createHash("sha256").update(`kriltrans:${token}`).digest("hex").slice(0, 48) : null;
}

export type BotStatus = {
  token: boolean;
  appUrl: string | null;
  username: string | null;
  webhook: string | null;
  pending: number;
  lastError: string | null;
};

/** Стан бота для сторінки «Telegram»: чи є токен, чи під'єднано webhook. */
export async function botStatus(): Promise<BotStatus> {
  const appUrl = process.env.APP_URL ?? null;
  if (!process.env.TELEGRAM_BOT_TOKEN) return { token: false, appUrl, username: null, webhook: null, pending: 0, lastError: null };
  const [me, info] = await Promise.all([
    tgCall<{ username?: string }>("getMe", {}),
    tgCall<{ url?: string; pending_update_count?: number; last_error_message?: string }>("getWebhookInfo", {}),
  ]);
  return { token: true, appUrl, username: me?.username ?? null, webhook: info?.url || null, pending: info?.pending_update_count ?? 0, lastError: info?.last_error_message ?? null };
}

/** Під'єднати бота до програми: webhook і список команд. */
export async function connectWebhook(): Promise<string | null> {
  const appUrl = process.env.APP_URL?.replace(/\/$/, "");
  if (!process.env.TELEGRAM_BOT_TOKEN) return "Немає токена бота (TELEGRAM_BOT_TOKEN у налаштуваннях хостингу)";
  if (!appUrl?.startsWith("https://")) return "Немає адреси програми (APP_URL, з https://) у налаштуваннях хостингу";
  const ok = await tgCall("setWebhook", {
    url: `${appUrl}/api/telegram`,
    secret_token: webhookSecret(),
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  });
  if (!ok) return "Telegram не прийняв адресу. Перевірте токен і APP_URL.";
  await tgCall("setMyCommands", { commands: [{ command: "start", description: "Почати / меню" }, { command: "cancel", description: "Скасувати" }] });
  return null;
}
