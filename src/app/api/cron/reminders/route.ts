import { NextResponse } from "next/server";
import { todayKyiv } from "@/lib/domain";
import { buildReminderMessage } from "@/lib/reminders";
import { getServiceStore, orgOf } from "@/lib/store";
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
  // Кожному кабінету — лише його документи: партнер не отримує наших, а ми його.
  const out: Record<string, unknown>[] = [];
  for (const org of new Set(["main", ...documents.map(orgOf)])) {
    const mine = documents.filter((d) => orgOf(d) === org);
    const { due, text } = buildReminderMessage(mine, sent, vehicles, drivers, today, process.env.APP_URL);
    if (!text || dry) {
      out.push({ org, due: due.length, text });
      continue;
    }
    const results = await Promise.all((await adminChats({ store, org })).map((id) => sendTelegram(id, text)));
    if (results.some(Boolean)) for (const r of due) await store.insert("reminder_log", { document_id: r.document.id, stage: r.stage });
    out.push({ org, due: due.length, sentTo: results.filter(Boolean).length });
  }
  return NextResponse.json({ today, reminders: out });
}
