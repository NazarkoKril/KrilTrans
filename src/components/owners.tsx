import { ArrowRight, Eye, EyeOff, Satellite } from "lucide-react";
import Link from "next/link";
import { PendingButton } from "@/components/pending-button";
import { Badge } from "@/components/ui";
import { allowGps, moveVehicle, openOrg, shareOwner } from "@/lib/owner-actions";
import { ShareFields } from "@/components/share-fields";
import type { AppData } from "@/lib/data";
import { vehicleName } from "@/lib/domain";
import type { Owner, Vehicle } from "@/lib/types";

const check = "size-4 shrink-0 accent-zinc-900";

/** Кому перенести і що взяти разом. Для партнера, бо в нього окремий кабінет, вибір важливіший. */
export function MoveFields({ owners, except }: { owners: Owner[]; except?: string | null }) {
  return (
    <>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label className="label">Перенести до</label>
          <select name="owner_id" required defaultValue="" className="field">
            <option value="" disabled>Виберіть власника</option>
            {owners.filter((o) => o.id !== except).map((o) => <option key={o.id} value={o.id}>{o.name}{o.kind === "partner" ? " · окремий кабінет" : ""}</option>)}
          </select>
        </div>
        <PendingButton className="btn">Перенести</PendingButton>
      </div>
      <div className="mt-2 grid gap-1.5 text-xs text-zinc-600">
        <label className="flex items-center gap-2"><input type="checkbox" name="trailer" defaultChecked className={check} /> разом з причепом</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="drivers" defaultChecked className={check} /> разом з водіями (якщо переносите в окремий кабінет чи з нього)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="history" className={check} /> віддати й минулі витрати, доходи та зарплату (інакше вони лишаються в попереднього власника)</label>
      </div>
    </>
  );
}

/** Усі машини й водії, разом із тими, що в нас не показуються. */
export type OwnersView = Pick<AppData, "owners" | "vehicleById" | "driverById">;

/** Машини одного власника: позначити й перенести іншому. */
export function OwnerGroup({ owner, list, d }: { owner: Owner | null; list: Vehicle[]; d: OwnersView }) {
  const trucks = list.filter((v) => v.kind === "truck");
  // Причіп під фурою того самого власника видно в рядку фури.
  const trailers = list.filter((v) => v.kind === "trailer" && !trucks.some((t) => t.trailer_id === v.id));
  const names = (v: Vehicle) => [v.current_driver_id, v.second_driver_id].map((x) => (x ? d.driverById.get(x)?.full_name : null)).filter(Boolean).join(", ");
  const partner = owner?.kind === "partner";
  const shown = !partner || owner.shared !== false;
  return (
    <section className={`tile p-4 sm:p-5 ${owner ? "" : "ring-2 ring-amber-300"}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">{owner?.name ?? "Власника не вказано"}</h3>
          <p className="text-xs text-zinc-500">
            Фур: {trucks.length}{trailers.length ? ` · причепів окремо: ${trailers.length}` : ""}{owner?.kind === "partner" ? " · окремий кабінет" : ""}{owner?.note ? ` · ${owner.note}` : ""}
          </p>
        </div>
        {partner && <OpenCabinet id={owner.id} />}
      </div>
      {partner && (
        <details className={`mb-3 rounded-xl px-3 py-2 text-sm ${shown ? "bg-emerald-50 text-emerald-950" : "bg-zinc-100 text-zinc-700"}`}>
          <summary className="cursor-pointer">
            {shown ? <Eye className="mr-1.5 inline size-4" /> : <EyeOff className="mr-1.5 inline size-4" />}
            {shown ? `У вас видно: ${["фури й ремонти", owner.share_gps !== false && "GPS", owner.share_money && "гроші", owner.share_pay && "зарплата"].filter(Boolean).join(", ")}` : "У вас не показується, лише в його кабінеті"}
          </summary>
          <form action={shareOwner} className="mt-3 mb-1">
            <input type="hidden" name="id" value={owner.id} />
            <ShareFields owner={owner} />
            <PendingButton className="btn mt-3 py-1.5 text-xs">Зберегти галочки</PendingButton>
          </form>
        </details>
      )}
      {list.length === 0 ? <p className="text-sm text-zinc-500">Машин ще немає. Перенесіть сюди з іншого власника або додайте нову.</p> : (
        <form action={moveVehicle}>
          <ul className="divide-y divide-zinc-100">
            {[...trucks, ...trailers].map((v) => (
              <li key={v.id} className="flex items-center gap-3 py-2 text-sm">
                <input type="checkbox" name="vehicle_id" value={v.id} aria-label={`Позначити ${vehicleName(v)}`} className={check} />
                <div className="min-w-0 flex-1">
                  {shown ? <Link href={`/fleet/${v.id}`} className="font-medium hover:underline">{vehicleName(v)}</Link> : <span className="font-medium">{vehicleName(v)}</span>}
                  <span className="text-zinc-500"> · {v.kind === "trailer" ? "причіп" : [v.make, v.model].filter(Boolean).join(" ")}</span>
                  <div className="truncate text-xs text-zinc-500">{[v.trailer_id ? `причіп ${vehicleName(d.vehicleById.get(v.trailer_id))}` : null, names(v) || null].filter(Boolean).join(" · ")}</div>
                </div>
                {owner?.kind === "partner" && v.kind === "truck" && !v.gps_ok && (
                  <button formAction={allowGps} formNoValidate name="gps_vehicle" value={v.id} className="btn-ghost shrink-0 py-1 text-xs"><Satellite className="size-3.5" /> Дозволити GPS</button>
                )}
              </li>
            ))}
          </ul>
          <details className="mt-3 rounded-xl bg-zinc-50 px-3 py-2" open={!owner}>
            <summary className="cursor-pointer text-sm text-zinc-600">Перенести позначені</summary>
            <div className="mt-2"><MoveFields owners={d.owners} except={owner?.id} /></div>
          </details>
        </form>
      )}
    </section>
  );
}

export function OpenCabinet({ id, back = "/", label = "Відкрити кабінет" }: { id: string; back?: string; label?: string }) {
  return (
    <form action={openOrg}>
      <input type="hidden" name="org" value={id} />
      <input type="hidden" name="back" value={back} />
      <PendingButton className="btn-ghost py-1.5 text-xs">{label} <ArrowRight className="size-3.5" /></PendingButton>
    </form>
  );
}

export function OwnerBadge({ v, d }: { v: Vehicle; d: AppData }) {
  if (d.owners.length < 2) return null;
  const o = d.owners.find((x) => x.id === v.owner_id);
  return o ? <Badge tone={o.kind === "partner" ? "bg-sky-100 text-sky-800" : "bg-zinc-100 text-zinc-700"}>Власник: {o.name}</Badge> : null;
}
