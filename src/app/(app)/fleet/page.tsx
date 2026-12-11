import Link from "next/link";
import { Badge, DirectionDot, Empty, PageHeader } from "@/components/ui";
import { loadAll } from "@/lib/data";
import { expiryState, inDirection, matches } from "@/lib/domain";
import { VEHICLE_KIND, VEHICLE_STATUS } from "@/lib/labels";
import type { VehicleStatus } from "@/lib/types";

export default async function FleetPage({ searchParams }: PageProps<"/fleet">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = typeof sp.status === "string" ? (sp.status as VehicleStatus) : null;
  const d = await loadAll();

  const vehicles = inDirection(d.vehicles, d.direction)
    .filter((v) => !status || v.status === status)
    .filter((v) => matches([v.plate, v.short_code, v.make, v.model, v.vin], q));

  return (
    <>
      <PageHeader
        title="Автопарк"
        subtitle={`${vehicles.length} одиниць техніки`}
        action={<Link href="/fleet/new" className="btn">＋ Додати</Link>}
      />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Пошук: номер, марка, VIN…" className="field max-w-xs" />
        <select name="status" defaultValue={status ?? ""} className="field w-auto">
          <option value="">Усі статуси</option>
          {Object.entries(VEHICLE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <button className="btn-ghost">Знайти</button>
      </form>

      {vehicles.length === 0 ? (
        <Empty>Нічого не знайдено</Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {vehicles.map((v) => {
            const driver = v.current_driver_id ? d.driverById.get(v.current_driver_id) : null;
            const docs = d.documents.filter((doc) => doc.vehicle_id === v.id && !doc.archived_at);
            const bad = docs.filter((doc) => ["expired", "week", "soon"].includes(expiryState(doc.expires_on, d.today)));
            const toService = v.next_service_km != null && v.odometer_km != null ? v.next_service_km - v.odometer_km : null;
            return (
              <Link
                key={v.id}
                href={`/fleet/${v.id}`}
                className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs transition hover:border-zinc-300 hover:shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-lg font-semibold tracking-tight">{v.plate}</div>
                    <div className="text-xs text-zinc-500">
                      {v.make} {v.model} {v.year && `· ${v.year}`} · {VEHICLE_KIND[v.kind]}
                    </div>
                  </div>
                  <Badge tone={VEHICLE_STATUS[v.status].tone}>{VEHICLE_STATUS[v.status].label}</Badge>
                </div>
                <div className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Водій</span>
                    <span className={driver ? "" : "text-rose-600"}>{driver?.full_name ?? "немає"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Пробіг</span>
                    <span className="tabular-nums">{v.odometer_km?.toLocaleString("uk-UA") ?? "—"} км</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">До ТО</span>
                    <span className={`tabular-nums ${toService != null && toService <= 2000 ? "font-medium text-orange-700" : ""}`}>
                      {toService != null ? `${toService.toLocaleString("uk-UA")} км` : "—"}
                    </span>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <DirectionDot direction={d.directionById.get(v.direction_id)} />
                  {bad.length > 0 && <Badge tone="bg-rose-100 text-rose-800">документи: {bad.length}</Badge>}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
