import { PendingButton } from "@/components/pending-button";
import { ViewTransition } from "react";
import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { ExportLinks } from "@/components/print-button";
import { Badge, DirectionDot, Empty, PageHeader } from "@/components/ui";
import { SlidePill } from "@/components/slide-pill";
import { Crew, Kit, Plate, VehiclePhoto, vehicleName } from "@/components/vehicle";
import { OwnerBadge } from "@/components/owners";
import { ProblemItem } from "@/components/problems";
import { loadAll } from "@/lib/data";
import { openProblemsByUnit } from "@/lib/problems";
import { expiryState, inDirection, matches } from "@/lib/domain";
import { COUPLING, VEHICLE_STATUS } from "@/lib/labels";
import type { Vehicle, VehicleStatus } from "@/lib/types";

export default async function FleetPage({ searchParams }: PageProps<"/fleet">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const onlyProblems = sp.problems === "1";
  const tab = sp.tab === "trailers" ? "trailers" : "trucks";
  const status = typeof sp.status === "string" ? (sp.status as VehicleStatus) : null;
  const d = await loadAll();
  const owner = d.owners.length > 1 && typeof sp.owner === "string" ? sp.owner : "";

  const problems = openProblemsByUnit(d.problems);
  const trailerOf = (v: Vehicle) => (v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined);
  // Комплект — фура разом зі своїм причепом: фільтри й пошук дивляться на обидві половини.
  const kit = (v: Vehicle) => [v, v.kind === "truck" ? trailerOf(v) : undefined].filter((x): x is Vehicle => Boolean(x));
  const keep = (v: Vehicle) =>
    (!onlyProblems || kit(v).some((x) => problems.has(x.id))) &&
    (!status || kit(v).some((x) => x.status === status)) &&
    (!owner || kit(v).some((x) => (owner === "none" ? !x.owner_id : x.owner_id === owner))) &&
    matches(kit(v).flatMap((x) => [x.plate, x.alias, x.make, x.model, x.vin]), q);
  const allTrailers = tab === "trailers" && !onlyProblems;
  const kits = allTrailers ? [] : inDirection(d.vehicles, d.direction).filter(keep);
  // Причіп, що стоїть окремо, показуємо після комплектів.
  const trailers = inDirection(d.trailers, d.direction).filter((v) => (allTrailers || !d.truckByTrailer.has(v.id)) && keep(v));

  const problemCount = new Set(d.problems.filter((p) => p.status === "open").map((p) => p.id)).size;
  const badDocs = (id: string) =>
    d.documents.filter((doc) => doc.vehicle_id === id && !doc.archived_at && ["expired", "week", "soon"].includes(expiryState(doc.expires_on, d.today))).length;

  return (
    <>
      <PageHeader
        title="Автопарк"
        subtitle={`${inDirection(d.vehicles, d.direction).length} фур (БДФ) · ${inDirection(d.trailers, d.direction).length} причепів`}
        action={<span className="flex flex-wrap gap-2"><ExportLinks report="fleet" /><Link href={`/fleet/new?kind=${tab === "trucks" ? "truck" : "trailer"}`} className="btn">＋ Додати</Link></span>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex rounded-2xl bg-zinc-200/70 p-1 text-sm">
          <SlidePill id="fleet-tabs" active={onlyProblems ? "" : tab} className="rounded-xl bg-white shadow-sm" />
          {[["trucks", "Комплекти"], ["trailers", "Усі причепи"]].map(([id, label]) => (
            <Link
              key={id}
              data-on={tab === id && !onlyProblems}
              href={`/fleet?tab=${id}`}
              className={`rounded-xl px-4 py-1.5 font-medium ${tab === id && !onlyProblems ? "bg-white shadow-sm" : "text-zinc-600"}`}
            >
              {label}
            </Link>
          ))}
        </div>
        <Link
          href={onlyProblems ? "/fleet" : "/fleet?problems=1"}
          className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-sm font-semibold transition ${onlyProblems ? "bg-rose-600 text-white" : problemCount ? "bg-rose-100 text-rose-700 hover:bg-rose-200" : "bg-zinc-200/70 text-zinc-500"}`}
        >
          <CircleAlert className="size-4" /> З проблемами{problemCount ? ` · ${problemCount}` : ""}
        </Link>
        <form className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-1">
          <input type="hidden" name="tab" value={tab} />
          {onlyProblems && <input type="hidden" name="problems" value="1" />}
          <input name="q" defaultValue={q} placeholder="Номер, псевдонім, марка…" className="field min-w-0 flex-1 sm:max-w-xs" />
          <select name="status" defaultValue={status ?? ""} className="field w-auto">
            <option value="">Усі статуси</option>
            {Object.entries(VEHICLE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          {d.owners.length > 1 && (
            <select name="owner" defaultValue={owner} aria-label="Власник" className="field w-auto">
              <option value="">Усі власники</option>
              {d.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              <option value="none">Не вказано</option>
            </select>
          )}
          <PendingButton className="btn-ghost">Знайти</PendingButton>
        </form>
      </div>

      {kits.length + trailers.length === 0 && <Empty>{onlyProblems ? "Відкритих проблем немає" : "Нічого не знайдено"}</Empty>}
      {kits.length > 0 && <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{kits.map((v) => <UnitCard key={v.id} v={v} />)}</div>}
      {trailers.length > 0 && (
        <>
          {!allTrailers && <h2 className="mt-8 mb-3 text-lg font-semibold">Причепи без фури <span className="font-normal text-zinc-400">{trailers.length}</span></h2>}
          <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{trailers.map((v) => <UnitCard key={v.id} v={v} />)}</div>
        </>
      )}
    </>
  );

  /** Картка комплекту (фура + причіп, кожна половина відкриває своє) або окремого причепа. */
  function UnitCard({ v }: { v: Vehicle }) {
    const units = kit(v);
    const trailer = units[1];
    const truck = v.kind === "trailer" ? d.truckByTrailer.get(v.id) : undefined;
    const left = v.next_service_km != null && v.odometer_km != null ? v.next_service_km - v.odometer_km : null;
    const probs = [...new Map(units.flatMap((x) => problems.get(x.id) ?? []).map((p) => [p.id, p])).values()];
    return (
      <div className={`tile lift group overflow-hidden ${probs.length ? "ring-2 ring-rose-500" : ""}`}>
        <div className="flex gap-px">
          {units.map((x) => {
            const bad = badDocs(x.id);
            const own = problems.get(x.id)?.length ?? 0;
            return (
              <Link key={x.id} href={`/fleet/${x.id}`} aria-label={`Відкрити ${x.kind === "truck" ? "фуру" : "причіп"} ${vehicleName(x)}`} className={`unit-half relative block min-w-0 ${x === v ? "flex-[3]" : "flex-[2]"}`}>
                <ViewTransition name={`vphoto-${x.id}`} share="morph">
                  <div className="h-36 w-full overflow-hidden"><VehiclePhoto vehicle={x} className="h-36 w-full" /></div>
                </ViewTransition>
                {(x === v || x.status !== v.status) && <div className="absolute top-3 left-3"><Badge tone={`${VEHICLE_STATUS[x.status].tone} shadow-sm`}>{VEHICLE_STATUS[x.status].label}</Badge></div>}
                <div className="absolute right-2 bottom-2 flex flex-col items-end gap-1">
                  {own > 0 && <Badge tone="bg-rose-600 text-white shadow-sm"><CircleAlert className="size-3" /> проблема{own > 1 ? `: ${own}` : ""}</Badge>}
                  {bad > 0 && <Badge tone="bg-rose-600 text-white shadow-sm">документи: {bad}</Badge>}
                </div>
              </Link>
            );
          })}
        </div>
        {probs.length > 0 && (
          <div className="space-y-2 px-3 pt-3">
            {probs.map((p) => <ProblemItem key={p.id} p={p} vehicles={d.vehicleById} drivers={d.driverById} back={onlyProblems ? "/fleet?problems=1" : `/fleet?tab=${tab}`} compact />)}
          </div>
        )}
        <div className="p-4">
          {v.kind === "truck" ? <Kit truck={v} trailer={trailer} className="kit-wide" /> : <Plate vehicle={v} className="text-lg" />}
          <div className="mt-2 flex items-start justify-between gap-2">
            <div className="min-w-0 text-xs text-zinc-500">
              {v.make} {v.model}
              {v.power_hp && ` ${v.power_hp}`} {v.year && `· ${v.year}`}
              {v.kind === "trailer" && v.axles && ` · ${v.axles} осі`}
              {trailer && <span className="block">причіп {trailer.make}{trailer.axles ? ` · ${trailer.axles} осі` : ""}</span>}
            </div>
            <span className="flex flex-col items-end gap-1"><DirectionDot direction={d.directionById.get(v.direction_id)} /><OwnerBadge v={v} d={d} /></span>
          </div>
          {v.kind === "truck" ? (
            <div className="mt-3 space-y-2.5">
              <Crew drivers={[v.current_driver_id, v.second_driver_id].map((x) => (x ? d.driverById.get(x) : undefined))} />
              <div className="flex items-center justify-between text-sm">
                <span className="text-zinc-500">До ТО</span>
                <span className={`tabular-nums ${left != null && left <= 1000 ? "font-semibold text-orange-600" : ""}`}>{left != null ? `${left.toLocaleString("uk-UA")} км` : "—"}</span>
              </div>
            </div>
          ) : (
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-zinc-500">На фурі</span>{truck ? <Plate vehicle={truck} /> : <span className="text-zinc-500">вільний</span>}</div>
              <div className="flex justify-between"><span className="text-zinc-500">З’єднання</span><span>{v.coupling ? COUPLING[v.coupling] : "—"}</span></div>
            </div>
          )}
        </div>
      </div>
    );
  }
}
