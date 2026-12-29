import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/session";
import { demoView } from "@/lib/store";
import { gpsDigits } from "@/lib/gps-access";
import { WIALON_ID_BASE } from "@/lib/integrations/wialon";
import { freetrackConfigured, freetrackDay, freetrackSnapshotFast, kyivToday, plateDigits, type FtDay } from "@/lib/integrations/freetrack";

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
  if (!freetrackConfigured() || (await demoView())) {
    // Демо-маршрут: Київ → Житомир → Рівне зі стоянками й заправкою.
    const way: [number, number][] = [[50.45, 30.52], [50.42, 30.2], [50.36, 29.7], [50.27, 29.1], [50.25, 28.66], [50.3, 28.0], [50.45, 27.4], [50.6, 26.6], [50.62, 26.25]];
    const t0 = Date.parse(`${date}T05:00:00Z`);
    const route: [number, number, number][] = [];
    way.slice(0, -1).forEach(([a, b], i) => {
      const [c, e] = way[i + 1];
      for (let k = 0; k < 20; k++) route.push([a + ((c - a) * k) / 20 + Math.sin(k) * 0.01, b + ((e - b) * k) / 20, t0 + (i * 20 + k) * 180_000]);
    });
    route.push([...way[way.length - 1], t0 + 160 * 180_000]);
    const parkings = [route[45], route[110]].map((p, i) => ({ lat: p[0], lng: p[1], at: p[2], sec: i ? 2700 : 1500 }));
    const fuelEvents = [{ lat: route[45][0], lng: route[45][1], at: route[45][2], kind: "refuel" as const, liters: 204 }];
    return NextResponse.json({ ok: true, demo: true, day: { ...DEMO, date, route, parkings, fuelEvents } });
  }
  try {
    const allowed = await gpsDigits();
    if (allowed) {
      const unit = (await freetrackSnapshotFast()).snap.units.find((u) => u.id === id);
      if (!unit || !allowed.has(plateDigits(unit.name))) return NextResponse.json({ ok: false, error: "Цієї фури немає у вашому кабінеті" }, { status: 403 });
    }
    return NextResponse.json({ ok: true, day: await freetrackDay(id, date) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
