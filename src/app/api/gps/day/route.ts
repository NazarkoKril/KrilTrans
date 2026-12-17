import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/session";
import { WIALON_ID_BASE } from "@/lib/integrations/wialon";
import { freetrackConfigured, freetrackDay, kyivToday, type FtDay } from "@/lib/integrations/freetrack";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const DEMO: FtDay = {
  date: "",
  raw: [],
  totalTime: "14год, 28хв, 8с.",
  distance: "526.46 км",
  moving: "10год, 7хв, 55с.",
  parking: "4год, 28хв, 41с.",
  stops: "13",
  fuelStart: "489.4",
  refueled: "204.44",
  drained: "0",
  fuelEnd: "540.7",
  used: "153.14",
  consumption: "29.09(l/km) 15.11(l/h)",
};

/** Звіт за сьогодні по одній машині FreeTrack (лише для адмінів). */
export async function GET(req: NextRequest) {
  await requireAdmin();
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ ok: false, error: "Немає id машини" }, { status: 400 });
  const date = req.nextUrl.searchParams.get("date") ?? kyivToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > kyivToday()) return NextResponse.json({ ok: false, error: "Невірна дата" }, { status: 400 });
  if (id >= WIALON_ID_BASE) return NextResponse.json({ ok: false, error: "Звіт за день поки є лише для фур з FreeTrack." });
  if (!freetrackConfigured()) return NextResponse.json({ ok: true, demo: true, day: { ...DEMO, date } });
  try {
    return NextResponse.json({ ok: true, day: await freetrackDay(id, date) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
