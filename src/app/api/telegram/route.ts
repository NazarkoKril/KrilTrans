import { NextResponse } from "next/server";
import { runInBot } from "@/lib/bot/context";
import { handleUpdate, type TgUpdate } from "@/lib/bot/handler";
import { webhookSecret } from "@/lib/bot/setup";

/**
 * Webhook Telegram-бота. Telegram надсилає сюди кожне повідомлення і натискання
 * кнопки з секретом у заголовку — без нього запит ігнорується.
 */
export async function POST(request: Request) {
  const secret = webhookSecret();
  if (!secret || request.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const update = (await request.json().catch(() => null)) as TgUpdate | null;
  if (update) await runInBot({ actor: null }, () => handleUpdate(update));
  // Завжди 200: інакше Telegram повторюватиме те саме повідомлення.
  return NextResponse.json({ ok: true });
}
