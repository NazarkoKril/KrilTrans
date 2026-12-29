import { ViewTransition } from "react";
import { CircleAlert } from "lucide-react";
import Link from "next/link";
import { ExportLinks } from "@/components/print-button";
import { PendingButton } from "@/components/pending-button";
import { SlidePill } from "@/components/slide-pill";
import { Badge, DirectionDot, Empty, PageHeader } from "@/components/ui";
import { Crew, Plate, VehiclePhoto } from "@/components/vehicle";
import { OwnerBadge } from "@/components/owners";
import { ProblemItem } from "@/components/problems";
import { trailerOut } from "@/lib/trailers";
import { loadAll } from "@/lib/data";
import { openProblemsByUnit } from "@/lib/problems";
import { expiryState, inDirection, matches } from "@/lib/domain";
import { COUPLING, VEHICLE_STATUS } from "@/lib/labels";
import type { VehicleStatus } from "@/lib/types";

export default async function FleetPage({ searchParams }: PageProps<"/fleet">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const onlyProblems = sp.problems === "1";
  const tab = sp.tab === "trailers" ? "trailers" : "trucks";
  const status = typeof sp.status === "string" ? (sp.status as VehicleStatus) : null;
  const d = await loadAll();
  const owner = d.owners.length > 1 && typeof sp.owner === "string" ? sp.owner : "";

  const problems = openProblemsByUnit(d.problems);
  // «З проблемами»: фури й причепи разом, щоб одразу бачити всю зчепку.
  const source = onlyProblems ? [...d.vehicles, ...d.trailers].filter((v) => problems.has(v.id)) : tab === "trucks" ? d.vehicles : d.trailers;
  const list = inDirection(source, d.direction)
    .filter((v) => !status || v.status === status)
    .filter((v) => !owner || (owner === "none" ? !v.owner_id : v.owner_id === owner))
    .filter((v) => matches([v.plate, v.alias, v.make, v.model, v.vin], q));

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
          {[["trucks", "Фури"], ["trailers", "Причепи"]].map(([id, label]) => (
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

      {list.length === 0 ? (
        <Empty>{onlyProblems ? "Відкритих проблем немає" : "Нічого не знайдено"}</Empty>
      ) : (
        <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((v) => {
            const bad = badDocs(v.id);
            const trailer = v.trailer_id ? d.vehicleById.get(v.trailer_id) : null;
            const truck = v.kind === "trailer" ? d.truckByTrailer.get(v.id) : null;
            const left = v.next_service_km != null && v.odometer_km != null ? v.next_service_km - v.odometer_km : null;
            const probs = problems.get(v.id) ?? [];
            const trailerProblem = trailer ? (problems.get(trailer.id) ?? []).some((p) => p.scope === "trailer") : false;
            return (
              <div key={v.id} className={`tile group overflow-hidden transition hover:-translate-y-0.5 ${probs.length ? "ring-2 ring-rose-500" : ""}`}>
                <Link href={`/fleet/${v.id}`} className="relative block">
                  <ViewTransition name={`vphoto-${v.id}`} share="morph">
                    <div className="h-36 w-full overflow-hidden">
                      <VehiclePhoto vehicle={v} className="h-36 w-full transition-transform duration-500 group-hover:scale-[1.04]" />
                    </div>
                  </ViewTransition>
                  <div className="absolute top-3 left-3"><Badge tone={`${VEHICLE_STATUS[v.status].tone} shadow-sm`}>{VEHICLE_STATUS[v.status].label}</Badge></div>
                  <div className="absolute top-3 right-3 flex flex-col items-end gap-1">
                    {probs.length > 0 && <Badge tone="bg-rose-600 text-white shadow-sm"><CircleAlert className="size-3" /> проблема{probs.length > 1 ? `: ${probs.length}` : ""}</Badge>}
                    {bad > 0 && <Badge tone="bg-rose-600 text-white shadow-sm">документи: {bad}</Badge>}
                  </div>
                </Link>
                {probs.length > 0 && (
                  <div className="space-y-2 px-3 pt-3">
                    {probs.map((p) => <ProblemItem key={p.id} p={p} vehicles={d.vehicleById} drivers={d.driverById} back={onlyProblems ? "/fleet?problems=1" : `/fleet?tab=${tab}`} compact />)}
                  </div>
                )}
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Plate vehicle={v} className="text-lg" />
                      <div className="text-xs text-zinc-500">
                        {v.make} {v.model}
                        {v.power_hp && ` ${v.power_hp}`} {v.year && `· ${v.year}`}
                        {v.kind === "trailer" && v.axles && ` · ${v.axles} осі`}
                      </div>
                    </div>
                    <span className="flex flex-col items-end gap-1"><DirectionDot direction={d.directionById.get(v.direction_id)} /><OwnerBadge v={v} d={d} /></span>
                  </div>

                  {v.kind === "truck" ? (
                    <div className="mt-3 space-y-2.5">
                      <Crew drivers={[v.current_driver_id, v.second_driver_id].map((x) => (x ? d.driverById.get(x) : undefined))} />
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-zinc-500">Причіп</span>
                        {trailer ? <span className={trailerProblem ? "rounded-lg ring-2 ring-rose-500" : ""}><Plate vehicle={trailer} />{trailerProblem && <span className="ml-1 text-xs font-medium text-rose-600">проблема</span>}</span> : <span className="text-amber-700">не прикріплено</span>}
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-zinc-500">До ТО</span>
                        <span className={`tabular-nums ${left != null && left <= 1000 ? "font-semibold text-orange-600" : ""}`}>
                          {left != null ? `${left.toLocaleString("uk-UA")} км` : "—"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-zinc-500">На фурі</span>
                        {truck ? <Plate vehicle={truck} /> : <span className="text-zinc-500">{trailerOut(v, truck ?? undefined, d.changeLog) ?? "вільний"}</span>}
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">З’єднання</span>
                        <span>{v.coupling ? COUPLING[v.coupling] : "—"}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
