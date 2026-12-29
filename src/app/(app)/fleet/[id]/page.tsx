import { SlidePill } from "@/components/slide-pill";
import { PendingButton } from "@/components/pending-button";
import { ViewTransition } from "react";
import { ActItem } from "@/components/acts";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocList } from "@/components/doc-list";
import { DocumentForm, EventForm, ExpenseForm, HandoverForm, IncomeForm, VehicleDataForm } from "@/components/forms";
import { ExpenseRow } from "@/components/expenses";
import { Gallery } from "@/components/gallery";
import { ProblemForm, ProblemHistory, ProblemItem } from "@/components/problems";
import { problemUnits } from "@/lib/problems";
import { TiresTab } from "@/components/tires-tab";
import { History } from "@/components/history";
import { findDuplicates } from "@/lib/alerts";
import { Badge, Card, DirectionDot, Disclosure, Empty } from "@/components/ui";
import { Avatar, Crew, Plate, VehiclePhoto, Kit } from "@/components/vehicle";
import { MoveFields, OwnerBadge } from "@/components/owners";
import { moveVehicle } from "@/lib/owner-actions";
import { updateCrew } from "@/lib/actions";
import { loadAll, type AppData } from "@/lib/data";
import { expenseTotal, formatDate, formatMoney, incomeAmount, inMonth, revenueFor, vehicleName } from "@/lib/domain";
import { COUPLING, EVENT_KIND, EXPENSE_CATEGORY, HANDOVER_CHECKS, VEHICLE_KIND, VEHICLE_STATUS } from "@/lib/labels";
import type { Vehicle } from "@/lib/types";

const TRUCK_TABS = [
  ["overview", "Огляд"],
  ["trailer", "Причіп"],
  ["documents", "Документи"],
  ["money", "Гроші"],
  ["tires", "Шини"],
  ["handovers", "Передачі"],
] as const;
const TRAILER_TABS = [
  ["overview", "Огляд"],
  ["documents", "Документи"],
  ["money", "Витрати"],
  ["tires", "Шини"],
] as const;

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-zinc-50 px-3 py-2.5">
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className="text-sm font-semibold">{value ?? "—"}</div>
    </div>
  );
}

function Specs({ v }: { v: Vehicle }) {
  const truck = v.kind === "truck";
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <Spec label="Марка, модель" value={[v.make, v.model].filter(Boolean).join(" ") || null} />
      {truck && <Spec label="Потужність" value={v.power_hp ? `${v.power_hp} к.с.` : null} />}
      <Spec label="Рік" value={v.year} />
      <Spec label="Колір" value={v.color} />
      {truck ? (
        <>
          <Spec label="AdBlue" value={v.adblue == null ? null : v.adblue ? "Є" : "Немає"} />
          <Spec label="Бак 1" value={v.tank1_l ? `${v.tank1_l} л` : null} />
          <Spec label="Бак 2" value={v.tank2_l ? `${v.tank2_l} л` : "Немає"} />
          <Spec label="GPS" value={v.gps_source === "wialon" ? "Wialon" : v.gps_source === "freetrack" ? "FreeTrack" : null} />
        </>
      ) : (
        <>
          <Spec label="Осей" value={v.axles} />
          <Spec label="З’єднання" value={v.coupling ? COUPLING[v.coupling] : null} />
        </>
      )}
      <Spec label="VIN" value={<span className="font-mono text-xs break-all">{v.vin ?? "—"}</span>} />
    </div>
  );
}

function DataCard({ v, d }: { v: Vehicle; d: AppData }) {
  return (
    <Card
      title={v.kind === "truck" ? "Дані фури" : "Дані причепа"}
      action={<History entries={d.changeLog.filter((e) => e.entity_id === v.id)} fields={["data", "photo"]} />}
    >
      <Specs v={v} />
      <div className="mt-3">
        <Disclosure label="Редагувати дані">
          <VehicleDataForm vehicle={v} />
        </Disclosure>
      </div>
      {d.owners.length > 1 && (
        <div className="mt-3">
          <Disclosure label={`Власник: ${d.owners.find((o) => o.id === v.owner_id)?.name ?? "не вказано"}`}>
            <form action={moveVehicle}>
              <input type="hidden" name="vehicle_id" value={v.id} />
              <input type="hidden" name="back" value={`/fleet/${v.id}`} />
              <MoveFields owners={d.owners} except={v.owner_id} />
            </form>
          </Disclosure>
        </div>
      )}
    </Card>
  );
}

export default async function VehiclePage({ params, searchParams }: PageProps<"/fleet/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const d = await loadAll();
  const v = d.vehicleById.get(id);
  if (!v) notFound();

  const isTruck = v.kind === "truck";
  const tabs = isTruck ? TRUCK_TABS : TRAILER_TABS;
  const tab = tabs.find(([t]) => t === sp.tab)?.[0] ?? "overview";
  const base = `/fleet/${v.id}`;
  const back = tab === "overview" ? base : `${base}?tab=${tab}`;

  const direction = d.directionById.get(v.direction_id);
  const currency = direction?.currency ?? "UAH";
  const month = d.today.slice(0, 7);
  const trailer = v.trailer_id ? d.vehicleById.get(v.trailer_id) : undefined;
  const truck = !isTruck ? d.truckByTrailer.get(v.id) : undefined;
  const crew = [v.current_driver_id, v.second_driver_id].map((x) => (x ? d.driverById.get(x) : undefined));
  const log = d.changeLog.filter((e) => e.entity === "vehicle" && e.entity_id === v.id);
  const lastHandover = d.handovers.find((h) => h.vehicle_id === v.id);
  const problems = d.problems.filter((p) => problemUnits(p).includes(v.id));
  const openProblems = problems.filter((p) => p.status === "open");

  // Екіпаж і причіп лише того самого власника, інакше кабінети змішались би.
  const sameOrg = (r: { org_id?: string }) => (r.org_id ?? "main") === (v.org_id ?? "main");
  const crewOptions = d.allDrivers.filter(sameOrg);
  // На фуру партнера можна поставити й нашого водія (якщо в нього там ще немає картки).
  const ourDrivers = v.org_id && v.org_id !== d.me.org ? d.drivers.filter((x) => (x.org_id ?? "main") === d.me.org && x.status !== "inactive" && !crewOptions.some((y) => y.linked_driver_id === x.id)) : [];
  const freeTrailers = d.trailers.filter(sameOrg).filter((t) => !d.truckByTrailer.has(t.id) || t.id === v.trailer_id);
  const busyTrailers = d.trailers.filter(sameOrg).filter((t) => d.truckByTrailer.has(t.id) && t.id !== v.trailer_id);

  return (
    <>
      <Link href={`/fleet${isTruck ? "" : "?tab=trailers"}`} className="mb-3 inline-block text-sm text-zinc-500 hover:underline">← Автопарк</Link>
      {(trailer || truck) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-500">Комплект</span>
          <Kit truck={truck ?? v} trailer={trailer ?? v} current={v.id} />
        </div>
      )}

      {/* Шапка з фото */}
      <section className="tile mb-5 overflow-hidden">
        <div className="grid md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <ViewTransition name={`vphoto-${v.id}`} share="morph">
            <div className="h-48 w-full overflow-hidden md:h-full md:min-h-56">
              <VehiclePhoto vehicle={v} className="h-full w-full" />
            </div>
          </ViewTransition>
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={VEHICLE_STATUS[v.status].tone}>{VEHICLE_STATUS[v.status].label}</Badge>
              <span className="chip">{VEHICLE_KIND[v.kind]}</span>
              <DirectionDot direction={direction} />
              <OwnerBadge v={v} d={d} />
            </div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              <Plate vehicle={v} href={false} />
            </h1>
            <p className="text-sm text-zinc-500">
              {v.make} {v.model} {v.power_hp && `· ${v.power_hp} к.с.`} {v.year && `· ${v.year}`}
            </p>

            {isTruck ? (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-xs text-zinc-500">Екіпаж</div>
                  <Crew drivers={crew} />
                </div>
                <div>
                  <div className="mb-1.5 text-xs text-zinc-500">Причіп</div>
                  {trailer ? (
                    <Link href={`${base}?tab=trailer`} className="text-sm hover:underline">
                      <Plate vehicle={trailer} href={false} />
                      <span className="block text-xs text-zinc-500">{trailer.axles} осі · {trailer.coupling ? COUPLING[trailer.coupling] : ""}</span>
                    </Link>
                  ) : (
                    <span className="text-sm text-amber-700">не прикріплено</span>
                  )}
                </div>
                <div>
                  <div className="mb-1 text-xs text-zinc-500">Пробіг</div>
                  <div className="text-lg font-semibold tabular-nums">{v.odometer_km?.toLocaleString("uk-UA") ?? "—"} км</div>
                </div>
                <div>
                  <div className="mb-1 text-xs text-zinc-500">До ТО</div>
                  {v.next_service_km != null && v.odometer_km != null ? (
                    <div className={`text-lg font-semibold tabular-nums ${v.next_service_km - v.odometer_km <= 1000 ? "text-orange-600" : ""}`}>
                      {(v.next_service_km - v.odometer_km).toLocaleString("uk-UA")} км
                    </div>
                  ) : "—"}
                </div>
              </div>
            ) : (
              <div className="mt-5 text-sm">
                <div className="mb-1 text-xs text-zinc-500">Зараз на фурі</div>
                {truck ? <Plate vehicle={truck} className="text-lg" /> : <span className="text-zinc-500">вільний</span>}
              </div>
            )}
          </div>
        </div>
        <nav className="no-scrollbar relative flex gap-1 overflow-x-auto border-t border-zinc-100 px-3 py-2">
          <SlidePill id={isTruck ? "truck-tabs" : "trailer-tabs"} active={tab} />
          {tabs.map(([t, label]) => (
            <Link
              key={t}
              data-on={tab === t}
              href={t === "overview" ? base : `${base}?tab=${t}`}
              className={`whitespace-nowrap rounded-xl px-3.5 py-1.5 text-sm font-medium ${tab === t ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      </section>

      <section id="problems" className={`mb-5 scroll-mt-24 ${openProblems.length ? "tile border-l-4 border-rose-500 p-4" : ""}`}>
        {openProblems.length > 0 && (
          <>
            <h2 className="mb-2 text-base font-semibold text-rose-700">Відкриті проблеми: {openProblems.length}</h2>
            <div className="grid gap-2 lg:grid-cols-2">
              {openProblems.map((p) => <ProblemItem key={p.id} p={p} vehicles={d.vehicleById} drivers={d.driverById} back={`${back}#problems`} />)}
            </div>
          </>
        )}
        <details className={openProblems.length ? "mt-3" : "group"}>
          <summary className={`cursor-pointer text-sm font-medium ${openProblems.length ? "" : "inline-flex rounded-xl px-1 text-rose-700 hover:underline"}`}>＋ Повідомити про проблему{problems.length > openProblems.length ? ` · вирішених раніше: ${problems.length - openProblems.length}` : ""}</summary>
          <div className={`mt-3 max-w-xl ${openProblems.length ? "" : "tile p-4"}`}>
            <ProblemForm vehicleId={v.id} hasTrailer={isTruck ? Boolean(v.trailer_id) : true} back={`${back}#problems`} />
            <ProblemHistory problems={problems} />
          </div>
        </details>
      </section>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-4">
            {isTruck && (
              <Card title="Стан і екіпаж" action={<History entries={log} fields={["status", "current_driver_id", "second_driver_id", "trailer_id", "direction_id", "odometer_km", "next_service_km", "handover"]} />}>
                <form action={updateCrew} className="grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="id" value={v.id} />
                  <div>
                    <label className="label">Статус</label>
                    <select name="status" defaultValue={v.status} className="field">
                      {Object.entries(VEHICLE_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label">Причіп</label>
                    <select name="trailer_id" defaultValue={v.trailer_id ?? ""} className="field">
                      <option value="">— без причепа —</option>
                      <optgroup label="Вільні">
                        {freeTrailers.map((t) => <option key={t.id} value={t.id}>{vehicleName(t)}</option>)}
                      </optgroup>
                      <optgroup label="Переставити з іншої фури">
                        {busyTrailers.map((t) => <option key={t.id} value={t.id}>{vehicleName(t)} — зараз на {vehicleName(d.truckByTrailer.get(t.id))}</option>)}
                      </optgroup>
                    </select>
                  </div>
                  <div>
                    <label className="label">Водій 1</label>
                    <select name="current_driver_id" defaultValue={v.current_driver_id ?? ""} className="field">
                      <option value="">— немає —</option>
                      {crewOptions.map((x) => <option key={x.id} value={x.id}>{x.full_name}{x.linked_driver_id ? " (наш)" : ""}</option>)}
                      {ourDrivers.length > 0 && <optgroup label="Наші водії">{ourDrivers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</optgroup>}
                    </select>
                  </div>
                  <div>
                    <label className="label">Водій 2 (якщо екіпаж із двох)</label>
                    <select name="second_driver_id" defaultValue={v.second_driver_id ?? ""} className="field">
                      <option value="">— немає —</option>
                      {crewOptions.map((x) => <option key={x.id} value={x.id}>{x.full_name}{x.linked_driver_id ? " (наш)" : ""}</option>)}
                      {ourDrivers.length > 0 && <optgroup label="Наші водії">{ourDrivers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}</optgroup>}
                    </select>
                  </div>
                  <div>
                    <label className="label">Пробіг на одометрі, км</label>
                    <input name="odometer_km" defaultValue={v.odometer_km ?? ""} inputMode="numeric" className="field" />
                  </div>
                  <div>
                    <label className="label">Наступне ТО на, км</label>
                    <input name="next_service_km" defaultValue={v.next_service_km ?? ""} inputMode="numeric" className="field" />
                  </div>
                  <p className="text-xs text-zinc-500 sm:col-span-2">
                    Пробіг пишіть просто числом з одометра: <b>412500</b> (пробіли теж можна: <b>412 500</b>).
                    Від нього рахується, скільки лишилось до ТО. Якщо водій уже на іншій фурі або причіп на іншій машині, їх буде переставлено сюди.
                  </p>
                  <div>
                    <label className="label">Напрямок</label>
                    <select name="direction_id" defaultValue={v.direction_id} className="field">
                      {d.directions.map((dir) => <option key={dir.id} value={dir.id}>{dir.name}</option>)}
                    </select>
                  </div>
                  <div className="flex items-end">
                    <PendingButton className="btn w-full">Зберегти</PendingButton>
                  </div>
                </form>
              </Card>
            )}
            <DataCard v={v} d={d} />
          </div>

          <div className="space-y-4">
            {isTruck && lastHandover && (
              <Card title="Остання передача" action={<Link href={`${base}?tab=handovers`} className="text-xs text-zinc-500 underline">усі</Link>}>
                <HandoverSummary h={lastHandover} d={d} />
              </Card>
            )}
            <Card title="Календар">
              {(() => {
                const ev = d.events.filter((e) => e.vehicle_id === v.id).sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1));
                return ev.length === 0 ? <Empty>Подій немає</Empty> : (
                  <ul className="space-y-2 text-sm">
                    {ev.slice(0, 6).map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-2">
                        <span className={e.done ? "text-zinc-400 line-through" : ""}>
                          {e.title} <span className="text-xs text-zinc-500">· {formatDate(e.starts_on)}</span>
                        </span>
                        <Badge tone={EVENT_KIND[e.kind].tone}>{EVENT_KIND[e.kind].label}</Badge>
                      </li>
                    ))}
                  </ul>
                );
              })()}
              <div className="mt-3">
                <Disclosure label="＋ Запланувати ремонт чи ТО">
                  <EventForm vehicles={d.allVehicles} drivers={d.drivers} vehicleId={v.id} back={back} />
                </Disclosure>
              </div>
            </Card>
            <Gallery v={v} back={back} />
            <RepairsCard v={v} d={d} q={typeof sp.rq === "string" ? sp.rq : ""} />
          </div>
        </div>
      )}

      {tab === "trailer" && isTruck && (
        trailer ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Card className="overflow-hidden p-0">
              <VehiclePhoto vehicle={trailer} className="h-48 w-full" />
              <div className="p-5">
                <Plate vehicle={trailer} className="text-xl" />
                <p className="text-sm text-zinc-500">{trailer.make} {trailer.model} · {VEHICLE_KIND.trailer}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/fleet/${trailer.id}`} className="btn-ghost">Відкрити картку причепа</Link>
                  <Link href={base} className="btn-ghost">Змінити причіп</Link>
                </div>
              </div>
            </Card>
            <div className="space-y-4">
              <DataCard v={trailer} d={d} />
              <Card title="Документи причепа">
                <DocList docs={d.documents.filter((x) => x.vehicle_id === trailer.id)} today={d.today} back={back} />
              </Card>
            </div>
          </div>
        ) : (
          <Empty>До цієї фури причіп не прикріплено. Вибрати його можна на вкладці «Огляд».</Empty>
        )
      )}

      {tab === "documents" && (
        <Card title="Документи">
          <DocList docs={d.documents.filter((x) => x.vehicle_id === v.id)} today={d.today} back={back} />
          <div className="mt-4">
            <Disclosure label="＋ Додати документ">
              <DocumentForm owner={`vehicle:${v.id}`} back={back} />
            </Disclosure>
          </div>
        </Card>
      )}

      {tab === "tires" && <TiresTab v={v} d={d} pos={typeof sp.pos === "string" ? sp.pos : null} />}
      {tab === "money" && <MoneyTab v={v} d={d} month={month} currency={currency} back={back} />}

      {tab === "handovers" && isTruck && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-4">
            {d.handovers.filter((h) => h.vehicle_id === v.id).length === 0 && <Empty>Передач ще не було</Empty>}
            {d.handovers.filter((h) => h.vehicle_id === v.id).map((h) => (
              <Card key={h.id} title={`Передача ${formatDate(h.handed_on)}`}>
                <HandoverSummary h={h} d={d} />
              </Card>
            ))}
          </div>
          <Card title="Нова передача">
            <p className="mb-3 text-xs text-zinc-500">Записує новий екіпаж і пробіг у фуру, а фото й відео пошкоджень зберігаються тут.</p>
            <HandoverForm vehicle={v} drivers={[...crewOptions, ...ourDrivers]} />
          </Card>
        </div>
      )}
    </>
  );
}

function HandoverSummary({ h, d }: { h: AppData["handovers"][number]; d: AppData }) {
  const names = (ids: string[]) => ids.map((x) => d.driverById.get(x)?.full_name ?? "?");
  const failed = Object.entries(h.checklist).filter(([, ok]) => !ok).map(([k]) => HANDOVER_CHECKS[k] ?? k);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex -space-x-2">{names(h.from_driver_ids).map((n) => <Avatar key={n} name={n} size="size-7" />)}</span>
        <span className="text-zinc-500">{names(h.from_driver_ids).join(", ") || "—"}</span>
        <span className="text-zinc-400">→</span>
        <span className="flex -space-x-2">{names(h.to_driver_ids).map((n) => <Avatar key={n} name={n} size="size-7" />)}</span>
        <span className="font-medium">{names(h.to_driver_ids).join(", ")}</span>
      </div>
      <div className="text-xs text-zinc-500">
        {formatDate(h.handed_on)}
        {h.odometer_km != null && ` · пробіг ${h.odometer_km.toLocaleString("uk-UA")} км`}
        {h.trailer_id && ` · причіп ${vehicleName(d.vehicleById.get(h.trailer_id))}`}
      </div>
      {failed.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {failed.map((f) => <Badge key={f} tone="bg-rose-100 text-rose-800">✕ {f}</Badge>)}
        </div>
      ) : Object.keys(h.checklist).length > 0 && (
        <Badge tone="bg-emerald-100 text-emerald-800">✓ Усе перевірено, без зауважень</Badge>
      )}
      {h.notes && <p className="rounded-xl bg-zinc-50 p-3">{h.notes}</p>}
      {h.media.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {h.media.map((m) =>
            m.kind === "video" ? (
              <video key={m.path} src={`/files/${m.path}`} controls className="aspect-square w-full rounded-xl bg-zinc-100 object-cover" />
            ) : (
              <a key={m.path} href={`/files/${m.path}`} target="_blank">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/files/${m.path}`} alt="" className="aspect-square w-full rounded-xl bg-zinc-100 object-cover" />
              </a>
            ),
          )}
        </div>
      ) : (
        <p className="text-xs text-zinc-500">Фото й відео не додавали.</p>
      )}
    </div>
  );
}

function MoneyTab({ v, d, month, currency, back }: { v: Vehicle; d: AppData; month: string; currency: string; back: string }) {
  if (d.me.role === "admin" && !d.me.money.includes(v.org_id ?? "main"))
    return (
      <Card title="Гроші">
        <p className="text-sm text-zinc-600">Дохід і витрати цієї фури веде її власник, у ваші підсумки вони не входять. Ремонти видно на вкладці «Огляд». Увімкнути гроші можна галочкою: <Link href="/profile#owners" className="underline">Профіль → Чиї фури</Link>.</p>
        <div className="mt-4"><Disclosure label="＋ Записати витрату на цю фуру"><ExpenseForm org={d.me.org} vehicles={[]} directions={d.directions} vehicleId={v.id} back={back} /></Disclosure></div>
      </Card>
    );
  const income = d.income.filter((x) => x.vehicle_id === v.id).sort((a, b) => (a.period_to < b.period_to ? 1 : -1));
  const expenses = d.expenses.filter((e) => e.vehicle_id === v.id).sort((a, b) => (a.spent_on < b.spent_on ? 1 : -1));
  const mIncome = income.filter((x) => inMonth(x.period_to, month));
  const mExp = expenses.filter((e) => inMonth(e.spent_on, month) && e.direction_id === v.direction_id);
  const revenue = revenueFor(mIncome, d.kmRates);
  const spent = expenseTotal(mExp);
  const km = mIncome.reduce((s, x) => s + x.km, 0);
  const isTruck = v.kind === "truck";
  const dupIds = new Set(findDuplicates(d.expenses).flat().map((e) => e.id));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="space-y-4">
        {isTruck && (<>
          <Card title="Акти від замовника" action={<a href="/expenses#acts" className="text-xs text-zinc-500 underline">усі акти</a>}>
            {d.acts.filter((a) => a.vehicle_id === v.id).length === 0 ? <Empty>Актів по цій фурі ще немає</Empty> : (
              <div>
                {d.acts.filter((a) => a.vehicle_id === v.id).slice(0, 8).map((a) => (
                  <ActItem key={a.id} act={a} lines={d.actLines.filter((l) => l.act_id === a.id)} vehicles={d.vehicles} back={back} />
                ))}
              </div>
            )}
          </Card>
          <Card title="Дохід по періодах">
            {income.length === 0 ? <Empty>Доходу ще не внесено</Empty> : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-zinc-500">
                  <tr><th className="py-1 font-medium">Період</th><th className="py-1 text-right font-medium">Км</th><th className="py-1 text-right font-medium">Сума</th></tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {income.map((x) => (
                    <tr key={x.id}>
                      <td className="py-2">{formatDate(x.period_from).slice(0, 5)} – {formatDate(x.period_to)}</td>
                      <td className="py-2 text-right tabular-nums">{x.km.toLocaleString("uk-UA", { maximumFractionDigits: 2 })}</td>
                      <td className="py-2 text-right tabular-nums">
                        {formatMoney(incomeAmount(x, d.kmRates), currency)}
                        <div className="text-[11px] text-zinc-500">{x.act_id ? "з акту" : x.amount != null ? "внесено вручну" : "оцінка за ставкою"}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="mt-4"><Disclosure label="＋ Додати дохід вручну"><IncomeForm vehicles={[]} vehicleId={v.id} back={back} /></Disclosure></div>
          </Card>
        </>)}
        <Card title="Витрати">
          {expenses.length === 0 ? <Empty>Витрат ще немає</Empty> : (
            <ul className="divide-y divide-zinc-100">
              {expenses.map((e) => <ExpenseRow key={e.id} e={e} back={back} duplicate={dupIds.has(e.id)} />)}
            </ul>
          )}
          <div className="mt-4"><Disclosure label="＋ Додати витрату"><ExpenseForm org={d.me.org} vehicles={[]} directions={d.directions} vehicleId={v.id} back={back} /></Disclosure></div>
        </Card>
      </div>
      <Card title="Цей місяць">
        <dl className="space-y-2 text-sm">
          {isTruck && <div className="flex justify-between"><dt className="text-zinc-500">Закрито км</dt><dd className="tabular-nums">{km.toLocaleString("uk-UA", { maximumFractionDigits: 0 })}</dd></div>}
          {isTruck && <div className="flex justify-between"><dt className="text-zinc-500">Дохід</dt><dd className="tabular-nums">{formatMoney(revenue, currency)}</dd></div>}
          <div className="flex justify-between"><dt className="text-zinc-500">Витрати</dt><dd className="tabular-nums">{formatMoney(spent, currency)}</dd></div>
          {isTruck && <div className="flex justify-between border-t border-zinc-100 pt-2 text-base font-semibold"><dt>Прибуток</dt><dd className={`tabular-nums ${revenue - spent < 0 ? "text-rose-600" : "text-emerald-700"}`}>{formatMoney(revenue - spent, currency)}</dd></div>}
          {isTruck && <div className="flex justify-between text-xs text-zinc-500"><dt>На 1 закритий км</dt><dd className="tabular-nums">{km ? `${((revenue - spent) / km).toFixed(2)} ${currency}` : "—"}</dd></div>}
        </dl>
      </Card>
    </div>
  );
}

/** Ремонти машини: згруповані за нарядом (Carbook) чи рахунком, з пошуком по запчастині. */
function RepairsCard({ v, d, q }: { v: Vehicle; d: AppData; q: string }) {
  const all = d.everyExpense.filter((e) => e.vehicle_id === v.id && (e.category === "repair" || e.category === "parts" || e.category === "tires"));
  const needle = q.trim().toLowerCase();
  const list = needle ? all.filter((e) => `${e.description ?? ""} ${e.supplier ?? ""}`.toLowerCase().includes(needle)) : all;
  const groups = new Map<string, typeof list>();
  for (const e of list) {
    const key = e.external_id ?? e.inbox_id ?? e.id;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const sorted = [...groups.values()].sort((a, b) => (a[0].spent_on < b[0].spent_on ? 1 : -1));
  const total = list.reduce((s, e) => s + Number(e.amount), 0);
  return (
    <Card title={`Ремонти і запчастини: ${formatMoney(total, "UAH")}`}>
      <form className="mb-3 flex gap-2">
        <input name="rq" defaultValue={q} placeholder="Пошук: колодки, наряд 1234, СТО…" className="field py-1.5 text-sm" />
        <PendingButton className="btn-ghost py-1.5 text-sm">Знайти</PendingButton>
      </form>
      {sorted.length === 0 ? <Empty>{needle ? "Нічого не знайдено" : "Ремонтів ще не записано"}</Empty> : (
        <ul className="divide-y divide-zinc-100 text-sm">
          {sorted.slice(0, 30).map((g) => {
            const first = g[0];
            const sum = g.reduce((s, e) => s + Number(e.amount), 0);
            const title = first.description?.split(":")[0] ?? EXPENSE_CATEGORY[first.category];
            return (
              <li key={first.id} className="py-2">
                <details>
                  <summary className="flex cursor-pointer justify-between gap-3">
                    <span className="min-w-0">
                      {g.length > 1 ? title : first.description ?? EXPENSE_CATEGORY[first.category]}
                      <span className="text-xs text-zinc-500"> · {formatDate(first.spent_on)}{first.supplier ? ` · ${first.supplier}` : ""}{g.length > 1 ? ` · ${g.length} поз.` : ""}</span>
                      {first.source === "carbook" && <Badge tone="ml-1 bg-violet-100 text-violet-800">Carbook</Badge>}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatMoney(sum, first.currency)}</span>
                  </summary>
                  {g.length > 1 && (
                    <ul className="mt-1 space-y-0.5 pl-3 text-xs text-zinc-600">
                      {g.map((e) => (
                        <li key={e.id} className="flex justify-between gap-2">
                          <span>{e.description?.split(": ").slice(1).join(": ") || EXPENSE_CATEGORY[e.category]}</span>
                          <span className="tabular-nums">{formatMoney(Number(e.amount), e.currency)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
