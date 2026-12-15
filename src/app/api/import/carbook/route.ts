import { NextResponse } from "next/server";
import type { CarbookOrder } from "@/lib/integrations/carbook";
import { importCarbookOrders } from "@/lib/integrations/carbook-import";
import { getServiceStore } from "@/lib/store";

/**
 * Прийом нарядів Carbook. Захищено секретом IMPORT_SECRET.
 * Тіло — JSON: { orders: CarbookOrder[] } (формат у src/lib/integrations/carbook.ts).
 * Сюди надсилатиме синхронізація з API Carbook, коли буде доступ.
 */
export async function POST(request: Request) {
  const secret = process.env.IMPORT_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  let body: { orders?: CarbookOrder[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Очікується JSON" }, { status: 400 });
  }
  if (!Array.isArray(body.orders) || body.orders.length > 500) {
    return NextResponse.json({ error: "Потрібен масив orders (до 500 нарядів за раз)" }, { status: 400 });
  }
  return NextResponse.json({ results: await importCarbookOrders(getServiceStore(), body.orders) });
}
