import { NextResponse } from "next/server";
import { importAct } from "@/lib/act-import";
import { getServiceStore } from "@/lib/store";

/**
 * Прийом актів зі скрипта Gmail (див. integrations/gmail-import.gs).
 * Захищено секретом IMPORT_SECRET. Тіло запиту — JSON:
 * { messageId, subject, fileName, contentBase64 }
 */
export async function POST(request: Request) {
  const secret = process.env.IMPORT_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  let body: { messageId?: string; subject?: string; fileName?: string; contentBase64?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Очікується JSON" }, { status: 400 });
  }
  if (!body.fileName || !body.contentBase64) {
    return NextResponse.json({ error: "Потрібні fileName і contentBase64" }, { status: 400 });
  }
  const bytes = Uint8Array.from(Buffer.from(body.contentBase64, "base64"));
  if (bytes.length > 10 * 1024 * 1024) return NextResponse.json({ error: "Файл більший за 10 МБ" }, { status: 413 });

  const result = await importAct(
    getServiceStore(),
    { name: body.fileName, bytes },
    // Один лист може мати кілька актів (по одному на фуру), тому ключ — лист + файл.
    { source: "email", sourceRef: body.messageId ? `${body.messageId}:${body.fileName}` : null, subject: body.subject ?? null },
  );
  if (result.status === "skipped") return NextResponse.json({ status: "skipped", reason: result.reason });
  const { act } = result;
  return NextResponse.json({ status: act.status, id: act.id, plate: act.plate, period: [act.period_from, act.period_to], km: act.km, total: act.total, issues: act.issues });
}
