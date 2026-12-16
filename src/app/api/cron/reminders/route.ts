import { NextResponse } from "next/server";
import { todayKyiv } from "@/lib/domain";
import { buildReminderMessage } from "@/lib/reminders";
import { getServiceStore } from "@/lib/store";
import { sendTelegram } from "@/lib/telegram";
import { adminChats } from "@/lib/bot/notify";

/**
 * Щоденне нагадування про документи (запускає Vercel Cron, див. vercel.json).
 * Захищено секретом CRON_SECRET. Додайте ?dry=1, щоб побачити текст без надсилання.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const dry = new URL(request.url).searchParams.has("dry");
  const store = getServiceStore();
  const [documents, sent, vehicles, drivers] = await Promise.all([
    store.all("documents"),
    store.all("reminder_log"),
    store.all("vehicles"),
    store.all("drivers"),
  ]);
  const today = todayKyiv();
  const { due, text } = buildReminderMessage(documents, sent, vehicles, drivers, today, process.env.APP_URL);
  if (!text || dry) return NextResponse.json({ today, due: due.length, text });

  const chats = await adminChats(store);
  const results = await Promise.all(chats.map((id) => sendTelegram(id, text)));
  if (chats.length > 0 && results.some(Boolean)) {
    for (const r of due) await store.insert("reminder_log", { document_id: r.document.id, stage: r.stage });
  }
  return NextResponse.json({ today, due: due.length, sentTo: results.filter(Boolean).length });
}
