import "server-only";

/** Надіслати повідомлення в Telegram. Повертає false, якщо бот не налаштований або сталася помилка. */
export async function sendTelegram(chatId: string, text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  return res.ok;
}

/** Кому надсилати нагадування: ID чатів власників через кому. */
export function ownerChatIds(): string[] {
  return (process.env.TELEGRAM_OWNER_CHAT_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
