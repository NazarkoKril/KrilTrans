import { ArrowRightLeft, CircleCheck, Palmtree } from "lucide-react";
import { decideHandover, decideVacation } from "@/lib/actions";
import type { AppData } from "@/lib/data";
import { daysBetween, formatDate, vehicleName } from "@/lib/domain";
import { HANDOVER_CHECKS } from "@/lib/labels";
import type { CalendarEvent, Handover } from "@/lib/types";

/** Запит водія на відпустку: погодити чи відмовити. */
export function VacationCard({ e, d, back }: { e: CalendarEvent; d: AppData; back: string }) {
  const who = e.driver_id ? d.driverById.get(e.driver_id) : undefined;
  const truck = who ? d.vehicles.find((v) => v.current_driver_id === who.id || v.second_driver_id === who.id) : undefined;
  const days = daysBetween(e.starts_on, e.ends_on ?? e.starts_on) + 1;
  return (
    <form action={decideVacation} className="rounded-2xl border border-violet-200 bg-violet-50/50 p-3 text-sm">
      <input type="hidden" name="id" value={e.id} />
      <input type="hidden" name="back" value={back} />
      <div className="flex items-start gap-2">
        <Palmtree className="mt-0.5 size-4 shrink-0 text-violet-600" />
        <div className="min-w-0">
          <div className="font-semibold">{who?.full_name ?? "Водій"} просить відпустку</div>
          <div className="text-zinc-700">{formatDate(e.starts_on)} – {formatDate(e.ends_on)} · {days} дн.{truck ? ` · ${vehicleName(truck)}` : ""}</div>
          {e.notes && <div className="text-xs text-zinc-600">{e.notes}</div>}
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <button name="decision" value="approve" className="btn py-1.5 text-xs"><CircleCheck className="size-4" /> Погодити</button>
        <button name="decision" value="reject" className="btn-ghost py-1.5 text-xs text-rose-700">Відмовити</button>
      </div>
    </form>
  );
}

/** Водій передає машину: підтвердити — і екіпаж та пробіг зміняться. */
export function HandoverRequestCard({ h, d, back }: { h: Handover; d: AppData; back: string }) {
  const v = d.vehicleById.get(h.vehicle_id);
  const name = (id: string) => d.driverById.get(id)?.full_name ?? "—";
  const failed = Object.entries(h.checklist).filter(([, ok]) => !ok).map(([k]) => HANDOVER_CHECKS[k as keyof typeof HANDOVER_CHECKS] ?? k);
  return (
    <form action={decideHandover} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 text-sm">
      <input type="hidden" name="id" value={h.id} />
      <input type="hidden" name="back" value={back} />
      <div className="flex items-start gap-2">
        <ArrowRightLeft className="mt-0.5 size-4 shrink-0 text-amber-600" />
        <div className="min-w-0">
          <div className="font-semibold">Передача {vehicleName(v)}</div>
          <div className="text-zinc-700">
            {h.from_driver_ids.map(name).join(", ")} → {h.to_driver_ids.length ? h.to_driver_ids.map(name).join(", ") : "кому — ще не відомо"}
          </div>
          <div className="text-xs text-zinc-600">
            {formatDate(h.handed_on)} · пробіг {h.odometer_km?.toLocaleString("uk-UA") ?? "—"} км · {failed.length ? `зауваження: ${failed.join(", ")}` : "огляд без зауважень"}
          </div>
          {h.notes && <div className="text-xs text-zinc-600">{h.notes}</div>}
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <button name="decision" value="approve" className="btn py-1.5 text-xs"><CircleCheck className="size-4" /> Підтвердити передачу</button>
        <button name="decision" value="reject" className="btn-ghost py-1.5 text-xs text-rose-700">Відхилити</button>
      </div>
    </form>
  );
}
