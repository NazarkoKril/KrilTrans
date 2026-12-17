import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/session";
import { freetrackConfigured, freetrackDay, type FtDay } from "@/lib/integrations/freetrack";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const DEMO: FtDay = {
  raw: [],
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
  if (!freetrackConfigured()) return NextResponse.json({ ok: true, demo: true, day: DEMO });
  try {
    return NextResponse.json({ ok: true, day: await freetrackDay(id) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
