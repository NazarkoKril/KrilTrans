import { ArrowRight, Satellite } from "lucide-react";
import Link from "next/link";
import { PendingButton } from "@/components/pending-button";
import { Badge } from "@/components/ui";
import { allowGps, moveVehicle, openOrg } from "@/lib/owner-actions";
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

/** Машини одного власника: позначити й перенести іншому. */
export function OwnerGroup({ owner, list, d }: { owner: Owner | null; list: Vehicle[]; d: AppData }) {
  const trucks = list.filter((v) => v.kind === "truck");
  // Причіп під фурою того самого власника видно в рядку фури.
  const trailers = list.filter((v) => v.kind === "trailer" && !trucks.some((t) => t.trailer_id === v.id));
  const names = (v: Vehicle) => [v.current_driver_id, v.second_driver_id].map((x) => (x ? d.driverById.get(x)?.full_name : null)).filter(Boolean).join(", ");
  return (
    <section className={`tile p-4 sm:p-5 ${owner ? "" : "ring-2 ring-amber-300"}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">{owner?.name ?? "Власника не вказано"}</h3>
          <p className="text-xs text-zinc-500">
            Фур: {trucks.length}{trailers.length ? ` · причепів окремо: ${trailers.length}` : ""}{owner?.kind === "partner" ? " · окремий кабінет" : ""}{owner?.note ? ` · ${owner.note}` : ""}
          </p>
        </div>
        {owner?.kind === "partner" && <OpenCabinet id={owner.id} />}
      </div>
      {list.length === 0 ? <p className="text-sm text-zinc-500">Машин ще немає. Перенесіть сюди з іншого власника або додайте нову.</p> : (
        <form action={moveVehicle}>
          <ul className="divide-y divide-zinc-100">
            {[...trucks, ...trailers].map((v) => (
              <li key={v.id} className="flex items-center gap-3 py-2 text-sm">
                <input type="checkbox" name="vehicle_id" value={v.id} aria-label={`Позначити ${vehicleName(v)}`} className={check} />
                <div className="min-w-0 flex-1">
                  <Link href={`/fleet/${v.id}`} className="font-medium hover:underline">{vehicleName(v)}</Link>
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

/** Адмін нашої фірми дивиться на машину чи водія партнера: гроші — у кабінеті партнера. */
export function PartnerMoney({ org, d, back }: { org: string | undefined; d: AppData; back: string }) {
  if (!org || org === d.me.org) return null;
  const o = d.owners.find((x) => x.id === org);
  return (
    <div className="tile flex flex-col items-start gap-3 p-5">
      <p className="text-sm text-zinc-600">Це власність партнера: <b>{o?.name ?? "інший власник"}</b>. Його гроші й зарплата водіїв ведуться окремо, щоб не змішуватись з вашими підсумками.</p>
      <OpenCabinet id={org} back={back} label="Відкрити в кабінеті партнера" />
    </div>
  );
}

export function OwnerBadge({ v, d }: { v: Vehicle; d: AppData }) {
  if (d.owners.length < 2) return null;
  const o = d.owners.find((x) => x.id === v.owner_id);
  return o ? <Badge tone={o.kind === "partner" ? "bg-sky-100 text-sky-800" : "bg-zinc-100 text-zinc-700"}>Власник: {o.name}</Badge> : null;
}
