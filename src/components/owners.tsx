import { ArrowRight, ArrowRightLeft, Eye, EyeOff, Satellite } from "lucide-react";
import { PendingButton } from "@/components/pending-button";
import { Badge } from "@/components/ui";
import { Kit } from "@/components/vehicle";
import { allowGps, moveVehicle, openOrg, shareOwner } from "@/lib/owner-actions";
import { GiveTrailerForm, SwapTrailerForm, type OwnerOption, type TruckOption } from "@/components/trailer-forms";
import { trailerOptions, trailerOut } from "@/lib/trailers";
import { ShareFields } from "@/components/share-fields";
import type { AppData } from "@/lib/data";
import { vehicleName } from "@/lib/domain";
import type { Owner, Vehicle } from "@/lib/types";

const check = "size-4 shrink-0 accent-zinc-900";

/** Кому перенести і що саме: комплект, лише фуру чи лише причіп. alone — машина одна, комплекту немає; trailer — ця машина причіп. */
export function MoveFields({ owners, except, trailer = false, alone = trailer }: { owners: Owner[]; except?: string | null; trailer?: boolean; alone?: boolean }) {
  return (
    <>
      {!alone && (
        <div className="mb-2 flex flex-wrap gap-1.5 text-xs">
          {([["kit", "Комплект"], ["truck", "Лише фуру"], ["trailer", "Лише причіп"]] as const).map(([k, label], i) => (
            <label key={k} className="cursor-pointer">
              <input type="radio" name="what" value={k} defaultChecked={i === 0} className="peer sr-only" />
              <span className="chip px-3 py-1.5 peer-checked:bg-zinc-900 peer-checked:text-white">{label}</span>
            </label>
          ))}
        </div>
      )}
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
        {!trailer && <label className="flex items-center gap-2"><input type="checkbox" name="drivers" defaultChecked className={check} /> фуру разом з водіями (якщо переносите в окремий кабінет чи з нього)</label>}
        <label className="flex items-center gap-2"><input type="checkbox" name="history" className={check} /> віддати й минулі витрати, доходи та зарплату (інакше вони лишаються в попереднього власника)</label>
      </div>
    </>
  );
}

/** Усі машини й водії, разом із тими, що в нас не показуються. */
export type OwnersView = Pick<AppData, "owners" | "vehicleById" | "driverById" | "changeLog">;

/** Машини одного власника: позначити й перенести іншому. */
export function OwnerGroup({ owner, list, d }: { owner: Owner | null; list: Vehicle[]; d: OwnersView }) {
  const trucks = list.filter((v) => v.kind === "truck");
  // Причіп під фурою того самого власника видно в рядку фури.
  const trailers = list.filter((v) => v.kind === "trailer" && !trucks.some((t) => t.trailer_id === v.id));
  const names = (v: Vehicle) => [v.current_driver_id, v.second_driver_id].map((x) => (x ? d.driverById.get(x)?.full_name : null)).filter(Boolean).join(", ");
  const partner = owner?.kind === "partner";
  const all = [...d.vehicleById.values()];
  const holderOf = (t: Vehicle) => all.find((v) => v.trailer_id === t.id);
  const ownerName = (id: string | null | undefined) => d.owners.find((o) => o.id === id)?.name ?? "власника не вказано";
  const orgOfOwner = (o: Owner) => (o.kind === "partner" ? o.id : "main");
  const ownerOptions: OwnerOption[] = d.owners.map((o) => ({ id: o.id, name: o.name, org: orgOfOwner(o) }));
  const truckOptions: TruckOption[] = all.filter((v) => v.kind === "truck").map((v) => ({ id: v.id, name: vehicleName(v), owner: v.owner_id ?? null, trailer: v.trailer_id && d.vehicleById.has(v.trailer_id) ? vehicleName(d.vehicleById.get(v.trailer_id)) : undefined }));
  const formId = `move-${owner?.id ?? "none"}`;
  const about = (v: Vehicle) => {
    if (v.kind === "truck") {
      const t = v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined;
      return [names(v) || "без водія", t && t.owner_id !== v.owner_id ? `причіп: ${ownerName(t.owner_id)}` : null];
    }
    const h = holderOf(v);
    return [h ? `за фурою ${vehicleName(h)} (${ownerName(h.owner_id)})` : `причіп без фури${trailerOut(v, h, d.changeLog) ? `: ${trailerOut(v, h, d.changeLog)}` : ""}`];
  };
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
        <>
          <ul className="stagger divide-y divide-zinc-100">
            {[...trucks, ...trailers].map((v) => (
              <li key={v.id} className="relative py-2 text-sm">
                <div className="flex items-center gap-3 pr-11">
                <input form={formId} type="checkbox" name="vehicle_id" value={v.id} aria-label={`Позначити ${vehicleName(v)}`} className={check} />
                <div className="min-w-0 flex-1">
                  {v.kind === "truck" ? <Kit truck={v} trailer={v.trailer_id ? d.vehicleById.get(v.trailer_id) : null} links={shown} /> : <Kit trailer={v} links={shown} />}
                  <div className="mt-1 truncate text-xs text-zinc-500">{[[v.make, v.model].filter(Boolean).join(" "), ...about(v)].filter(Boolean).join(" · ")}</div>
                </div>
                {owner?.kind === "partner" && v.kind === "truck" && !v.gps_ok && (
                  <form action={allowGps}><input type="hidden" name="gps_vehicle" value={v.id} /><PendingButton className="btn-ghost shrink-0 py-1 text-xs"><Satellite className="size-3.5" /> Дозволити GPS</PendingButton></form>
                )}
                </div>
                <TrailerPanel v={v} />
              </li>
            ))}
          </ul>
          <details className="mt-3 rounded-xl bg-zinc-50 px-3 py-2" open={!owner}>
            <summary className="cursor-pointer text-sm text-zinc-600">Перенести позначені</summary>
            <form id={formId} action={moveVehicle} className="mt-2"><MoveFields owners={d.owners} except={owner?.id} /></form>
          </details>
        </>
      )}
    </section>
  );

  /** Причіп комплекту: замінити на інший або віддати іншому власнику. */
  function TrailerPanel({ v }: { v: Vehicle }) {
    const t = v.kind === "trailer" ? v : v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined;
    const holder = v.kind === "truck" ? v : holderOf(v);
    return (
      <details>
        <summary title="Причіп: замінити або віддати" aria-label={`Причіп: замінити або віддати, ${vehicleName(v)}`} className="btn-ghost absolute top-2.5 right-0 size-8 cursor-pointer list-none p-0"><ArrowRightLeft className="size-4" /></summary>
        <div className="mt-2 grid gap-4 rounded-2xl bg-zinc-50 p-3">
          {v.kind === "truck" && (
            <div>
              <h4 className="mb-2 text-sm font-semibold">{t ? "Замінити причіп" : "Поставити причіп"}</h4>
              <SwapTrailerForm truck={v.id} current={t ? { id: t.id, name: vehicleName(t) } : null} options={trailerOptions(v, { vehicles: all, driverById: d.driverById, owners: d.owners, changeLog: d.changeLog })} />
            </div>
          )}
          {t && (
            <div className={v.kind === "truck" ? "border-t border-zinc-200 pt-3" : ""}>
              <h4 className="mb-2 text-sm font-semibold">Віддати причіп іншому власнику або на іншу фуру</h4>
              <GiveTrailerForm key={`${t.owner_id}${holder?.id}`} trailer={{ id: t.id, name: vehicleName(t) }} holder={holder ? { id: holder.id, name: vehicleName(holder) } : undefined} owner={t.owner_id ?? null} org={t.org_id ?? "main"} owners={ownerOptions} trucks={truckOptions} />
            </div>
          )}
        </div>
      </details>
    );
  }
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
