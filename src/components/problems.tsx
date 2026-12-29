import { PendingButton } from "@/components/pending-button";
import { Camera, CircleAlert, CircleCheck } from "lucide-react";
import { FileInput } from "@/components/file-input";
import { reportProblem, resolveProblem } from "@/lib/actions";
import { formatDate, vehicleName } from "@/lib/domain";
import { PROBLEM_SCOPE } from "@/lib/problems";
import type { Driver, Vehicle, VehicleProblem } from "@/lib/types";

const when = (iso: string) =>
  new Date(iso).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });

/** Одна відкрита проблема з кнопкою «Проблема вирішена». */
export function ProblemItem({
  p,
  vehicles,
  drivers,
  back,
  compact,
}: {
  p: VehicleProblem;
  vehicles: Map<string, Vehicle>;
  drivers: Map<string, Driver>;
  back: string;
  compact?: boolean;
}) {
  const truck = p.vehicle_id ? vehicles.get(p.vehicle_id) : undefined;
  const trailer = p.trailer_id ? vehicles.get(p.trailer_id) : undefined;
  const driver = p.driver_id ? drivers.get(p.driver_id) : undefined;
  return (
    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-start gap-1.5 font-semibold"><CircleAlert className="mt-0.5 size-4 shrink-0" /> {p.text}</div>
          <div className="text-xs text-rose-900/80">
            {p.scope === "truck" ? `Фура ${vehicleName(truck)}` : p.scope === "trailer" ? `Причіп ${vehicleName(trailer)}` : `Не знаю, вся зчепка: ${vehicleName(truck)}${trailer ? ` + ${vehicleName(trailer)}` : ""}`}
            {driver ? ` · ${driver.full_name}${driver.phone ? `, ${driver.phone}` : ""}` : ""}
            {` · ${when(p.created_at)}`}
            {p.can_drive === false ? " · стоїть" : p.can_drive ? " · їде далі" : ""}
          </div>
        </div>
        {p.photos.length > 0 && (
          <span className="flex gap-1">
            {p.photos.map((ph, i) => (
              <a key={ph} href={`/files/${ph}`} target="_blank" className="chip bg-white"><Camera className="size-3" /> {i + 1}</a>
            ))}
          </span>
        )}
      </div>
      <form action={resolveProblem} className="mt-2 flex flex-wrap gap-2">
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="back" value={back} />
        {!compact && <input name="resolution" placeholder="Що зробили (необов'язково)" className="field min-w-0 flex-1 bg-white py-1.5 text-xs" />}
        <PendingButton className="btn bg-emerald-600 py-1.5 text-xs hover:bg-emerald-700"><CircleCheck className="size-4" /> Проблема вирішена</PendingButton>
      </form>
    </div>
  );
}

/** Форма «Проблема». Водій вибирає фуру, причіп чи «не знаю»; адмін — так само на будь-якій машині. */
export function ProblemForm({ vehicleId, hasTrailer, back, source }: { vehicleId?: string; hasTrailer: boolean; back: string; source?: "check" }) {
  return (
    <form action={reportProblem} className="space-y-3">
      {vehicleId && <input type="hidden" name="vehicle_id" value={vehicleId} />}
      <input type="hidden" name="back" value={back} />
      {source && <input type="hidden" name="source" value={source} />}
      <div className="flex flex-wrap gap-2">
        {(["truck", "trailer", "set"] as const)
          .filter((k) => hasTrailer || k !== "trailer")
          .map((k, i) => (
            <label key={k} className="cursor-pointer">
              <input type="radio" name="scope" value={k} defaultChecked={i === 0} className="peer sr-only" />
              <span className="chip px-3 py-2 peer-checked:bg-rose-600 peer-checked:text-white">{PROBLEM_SCOPE[k]}</span>
            </label>
          ))}
      </div>
      <textarea name="text" required rows={2} placeholder="Що сталося: не горить габарит, стук ззаду, тече…" className="field" />
      <FileInput name="photos" accept="image/*,video/*" multiple capture="environment" />
      <div className="flex flex-wrap gap-2">
        {([["yes", "Їду далі"], ["no", "Стою"]] as const).map(([k, label]) => (
          <label key={k} className="cursor-pointer">
            <input type="radio" name="can_drive" value={k} defaultChecked={k === "yes"} className="peer sr-only" />
            <span className="chip px-3 py-2 peer-checked:bg-zinc-900 peer-checked:text-white">{label}</span>
          </label>
        ))}
      </div>
      <PendingButton className="btn w-full bg-rose-600 py-3 hover:bg-rose-700">Надіслати адмінам</PendingButton>
    </form>
  );
}

/** Історія вирішених проблем. */
export function ProblemHistory({ problems }: { problems: VehicleProblem[] }) {
  const done = problems.filter((p) => p.status === "resolved");
  if (!done.length) return null;
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-zinc-600">Вирішені: {done.length}</summary>
      <ul className="mt-2 space-y-1.5">
        {done.map((p) => (
          <li key={p.id} className="text-zinc-700">
            <CircleCheck className="inline size-4 text-emerald-600" /> {p.text}
            <span className="text-xs text-zinc-500">
              {" "}· {PROBLEM_SCOPE[p.scope]} · {formatDate(p.created_at.slice(0, 10))}
              {p.resolved_at ? ` → ${formatDate(p.resolved_at.slice(0, 10))}` : ""}
              {p.resolution ? ` · ${p.resolution}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
