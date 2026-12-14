import { NextResponse } from "next/server";
import { processMail, type MailPayload } from "@/lib/mail-import";
import { getServiceStore } from "@/lib/store";

/**
 * Прийом листів зі скрипта Gmail (integrations/gmail-import.gs). Захищено секретом IMPORT_SECRET.
 * Тіло — JSON: { messageId, from, subject, date, body, attachments: [{ fileName, mimeType, contentBase64 }] }
 */
export async function POST(request: Request) {
  const secret = process.env.IMPORT_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  let body: MailPayload;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Очікується JSON" }, { status: 400 });
  }
  if (!body.messageId) return NextResponse.json({ error: "Потрібен messageId" }, { status: 400 });
  const size = (body.attachments ?? []).reduce((s, a) => s + (a.contentBase64?.length ?? 0) * 0.75, 0);
  if (size > 25 * 1024 * 1024) return NextResponse.json({ error: "Вкладення більші за 25 МБ" }, { status: 413 });

  const result = await processMail(getServiceStore(), body);
  if (result.status === "skipped") return NextResponse.json(result);
  const { mail } = result;
  return NextResponse.json({
    status: mail.status,
    id: mail.id,
    kind: mail.kind,
    acts: mail.act_ids.length,
    booked: mail.items.filter((i) => i.expense_id).length,
    waiting: mail.items.filter((i) => !i.expense_id).length,
    note: mail.note,
  });
}
