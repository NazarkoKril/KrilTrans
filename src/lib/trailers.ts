import { crewOf, vehicleName } from "./domain";
import { VEHICLE_STATUS } from "./labels";
import type { TrailerOption } from "@/components/trailer-forms";
import type { ChangeLog, Driver, Owner, Vehicle } from "./types";

/** Чому причіп без фури: «на ремонт · гальма». Поки він за фурою — null. */
export function trailerOut(t: Vehicle, holder: Vehicle | undefined, log: ChangeLog[]): string | null {
  if (holder) return null;
  const last = log.filter((e) => e.entity === "vehicle" && e.entity_id === t.id && e.field === "trailer_out").sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  // Статус могли змінити пізніше вручну: тоді стара причина вже не діє.
  if (last?.new_value && (t.status === "repair") === last.new_value.startsWith("на ремонт")) return last.new_value;
  return t.status === "repair" || t.status === "inactive" ? VEHICLE_STATUS[t.status].label.toLowerCase() : null;
}

/** Причепи, які можна поставити на цю фуру: свого кабінету, крім того, що вже на ній. */
export function trailerOptions(truck: Vehicle, d: { vehicles: Vehicle[]; driverById: Map<string, Driver>; owners: Owner[]; changeLog: ChangeLog[] }): TrailerOption[] {
  const org = (v: Vehicle) => v.org_id ?? "main";
  return d.vehicles
    .filter((t) => t.kind === "trailer" && org(t) === org(truck) && t.id !== truck.trailer_id)
    .map((t) => {
      const holder = d.vehicles.find((v) => v.trailer_id === t.id);
      const owner = t.owner_id !== truck.owner_id ? d.owners.find((o) => o.id === t.owner_id)?.name : undefined;
      return {
        id: t.id,
        name: vehicleName(t),
        truck: holder ? vehicleName(holder) : undefined,
        crew: holder ? crewOf(holder).map((x) => d.driverById.get(x)?.full_name).filter(Boolean).join(", ") || undefined : undefined,
        owner: owner ? `власник ${owner}` : undefined,
        state: trailerOut(t, holder, d.changeLog) ?? undefined,
      };
    });
}
