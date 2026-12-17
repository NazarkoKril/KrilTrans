import { after, NextResponse } from "next/server";
import { loadAll } from "@/lib/data";
import { requireAdmin } from "@/lib/session";
import { freetrackConfigured, freetrackSnapshotFast, plateDigits, type FtAlarm, type FtUnit } from "@/lib/integrations/freetrack";
import { vehicleName } from "@/lib/domain";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export type GpsPoint = FtUnit & { vehicleId: string | null; title: string; driver: string | null };

/** Демо: фури розкидані по трасах України, щоб було видно, як виглядатиме карта. */
function demoUnits(plates: string[]): FtUnit[] {
  const spots = [[50.45, 30.52], [49.84, 24.03], [49.99, 36.23], [46.48, 30.72], [48.46, 35.04], [49.23, 28.47], [50.62, 26.25], [48.92, 24.71], [47.84, 35.14], [51.5, 31.29], [49.44, 32.06], [50.91, 34.8]];
  return plates.map((p, i) => {
    const [lat, lng] = spots[i % spots.length];
    const moving = i % 3 !== 0;
    return {
      id: i + 1,
      name: p,
      lat: lat + ((i * 7) % 10) / 40,
      lng: lng + ((i * 3) % 10) / 30,
      angle: (i * 47) % 360,
      moving,
      speed: moving ? 62 + ((i * 9) % 25) : 0,
      ignition: moving,
      updated: null,
      motion: moving ? 3 : i % 2,
      stopSec: moving ? null : 1800 + i * 2900,
      fuel: 180 + ((i * 97) % 500),
      fuelCap: 800,
      power: moving ? 27.8 : 25.1,
      battery: 4.1,
      odometer: 612000 + i * 41234,
      rpm: moving ? 1250 : 0,
      satellites: 14,
    };
  });
}

export async function GET() {
  await requireAdmin();
  const d = await loadAll();
  const demo = !freetrackConfigured();
  let units: FtUnit[];
  let alarms: FtAlarm[] | null = null;
  let at = new Date().toISOString();
  try {
    if (demo) {
      units = demoUnits(d.vehicles.map((v) => v.plate));
      alarms = [
        { oblast: "Харківська область", raion: null, hromada: null, alerts: [{ type: "AIR", level: "Red" }] },
        { oblast: "Дніпропетровська область", raion: null, hromada: null, alerts: [{ type: "AIR", level: "Yellow" }] },
      ];
    } else {
      const { snap, refresh } = await freetrackSnapshotFast();
      ({ units, alarms } = snap);
      at = new Date(snap.at).toISOString();
      if (refresh) after(() => refresh);
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
  const byDigits = new Map(d.vehicles.map((v) => [plateDigits(v.plate), v]));
  const points: GpsPoint[] = units.map((u) => {
    const v = byDigits.get(plateDigits(u.name));
    const dr = v ? d.driverById.get(v.current_driver_id ?? "") : undefined;
    return { ...u, vehicleId: v?.id ?? null, title: v ? vehicleName(v) : u.name, driver: dr?.full_name ?? null };
  });
  return NextResponse.json({ ok: true, demo, at, points, alarms });
}
