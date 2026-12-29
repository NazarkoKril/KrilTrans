import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { EventForm } from "@/components/forms";
import { Badge, Disclosure, Empty, PageHeader } from "@/components/ui";
import { rescheduleEvent, toggleEventDone } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { addDays, daysBetween, eventsBetween, formatDate, vehicleName } from "@/lib/domain";
import { EVENT_KIND } from "@/lib/labels";
import type { CalendarEvent, EventKind } from "@/lib/types";

/** Події дня: по кожній машині — одна плашка (кілька робіт разом), решта окремо. */
function groupByVehicle(events: CalendarEvent[]) {
  const out: { vehicleId: string | null; list: CalendarEvent[]; kind: EventKind; left: number }[] = [];
  for (const e of events) {
    const g = e.vehicle_id ? out.find((x) => x.vehicleId === e.vehicle_id) : undefined;
    if (g) g.list.push(e);
    else out.push({ vehicleId: e.vehicle_id, list: [e], kind: e.kind, left: 0 });
  }
  for (const g of out) {
    g.left = g.list.filter((e) => !e.done).length;
    g.kind = g.list.some((e) => e.kind === "repair") ? "repair" : g.list[0].kind;
  }
  return out;
}

const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

function mondayOf(date: string) {
  const dow = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(date, -dow);
}

/** Календар на 2 тижні: ремонти, ТО, зміни, відпустки, кінці термінів документів. */
export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const sp = await searchParams;
  const d = await loadAll();
  const start = typeof sp.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? mondayOf(sp.from) : mondayOf(d.today);
  const end = addDays(start, 13);

  const vehicleIds = new Set(
    (d.direction === "all" ? d.allVehicles : d.allVehicles.filter((v) => v.direction_id === d.direction)).map((v) => v.id),
  );
  const driverIds = new Set(
    (d.direction === "all" ? d.drivers : d.drivers.filter((x) => x.direction_id === d.direction)).map((x) => x.id),
  );
  const visible = (vehicleId: string | null, driverId: string | null) =>
    vehicleId ? vehicleIds.has(vehicleId) : driverId ? driverIds.has(driverId) : true;

  const events = eventsBetween(d.events, start, end).filter((e) => visible(e.vehicle_id, e.driver_id));
  const docEnds = d.documents.filter(
    (doc) => !doc.archived_at && doc.expires_on && doc.expires_on >= start && doc.expires_on <= end && visible(doc.vehicle_id, doc.driver_id),
  );

  const days = Array.from({ length: 14 }, (_, i) => addDays(start, i));
  const who = (vehicleId: string | null, driverId: string | null) =>
    [vehicleId && vehicleName(d.vehicleById.get(vehicleId)), driverId && d.driverById.get(driverId)?.full_name].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader
        title="Календар"
        subtitle={
          <span className="flex items-center gap-3">
            <Link href={`/calendar?from=${addDays(start, -14)}`} className="underline">←</Link>
            {formatDate(start)} – {formatDate(end)}
            <Link href={`/calendar?from=${addDays(start, 14)}`} className="underline">→</Link>
            <Link href="/calendar" className="text-xs underline">сьогодні</Link>
          </span>
        }
      />
      <div className="mb-5">
        <Disclosure label="＋ Запланувати ремонт, ТО, зміну чи відпустку">
          <EventForm vehicles={d.allVehicles} drivers={d.drivers} back="/calendar" />
        </Disclosure>
      </div>

      {events.length === 0 && docEnds.length === 0 && (
        <div className="mb-3 md:hidden"><Empty>На ці два тижні нічого не заплановано</Empty></div>
      )}
      <div className="grid gap-2 md:grid-cols-7">
        {WEEKDAYS.map((w) => (
          <div key={w} className="hidden px-1 text-xs font-medium text-zinc-500 md:block">{w}</div>
        ))}
        {days.map((day, i) => {
          const dayEvents = events.filter((e) => e.starts_on <= day && (e.ends_on ?? e.starts_on) >= day);
          const dayDocs = docEnds.filter((doc) => doc.expires_on === day);
          const isToday = day === d.today;
          const empty = dayEvents.length === 0 && dayDocs.length === 0;
          return (
            <div
              key={day}
              className={`min-h-28 min-w-0 rounded-xl border bg-white p-2 ${isToday ? "border-zinc-900 ring-1 ring-zinc-900" : "border-zinc-200"} ${empty ? "hidden md:block" : ""} ${daysBetween(d.today, day) < 0 ? "opacity-60" : ""}`}
            >
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className={`font-semibold ${isToday ? "text-zinc-900" : "text-zinc-600"}`}>
                  <span className="md:hidden">{WEEKDAYS[i % 7]}, </span>
                  {formatDate(day).slice(0, 5)}
                </span>
                {isToday && <span className="text-[10px] font-medium uppercase text-zinc-500">сьогодні</span>}
              </div>
              <ul className="space-y-1">
                {groupByVehicle(dayEvents).map((g) =>
                  g.vehicleId ? (
                    <li key={g.vehicleId}>
                      <Link
                        href={`/calendar/visit?v=${g.vehicleId}&day=${day}`}
                        className={`block rounded-md px-1.5 py-1 text-xs transition hover:brightness-95 active:scale-[.98] ${EVENT_KIND[g.kind].tone} ${g.left === 0 ? "line-through opacity-60" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-1 font-medium">
                          <span className="truncate">{g.list.length > 1 ? EVENT_KIND[g.kind].label : g.list[0].title}</span>
                          {g.list.length > 1 && <span className="shrink-0 rounded-full bg-white/70 px-1.5 text-[10px] font-semibold">{g.list.length - g.left}/{g.list.length}</span>}
                        </div>
                        <div className="truncate opacity-80">{d.vehicleById.get(g.vehicleId)?.plate}</div>
                        {g.list.length > 1 ? (
                          <div className="truncate opacity-70">{g.list.map((e) => e.title).join(", ")}</div>
                        ) : (
                          g.list[0].original_starts_on && g.list[0].starts_on === day && <div className="opacity-80">перенесено з {formatDate(g.list[0].original_starts_on).slice(0, 5)}</div>
                        )}
                      </Link>
                    </li>
                  ) : (
                    g.list.map((e) => (
                      <li key={e.id}>
                        <details className="group">
                          <summary className={`cursor-pointer list-none rounded-md px-1.5 py-1 text-xs ${EVENT_KIND[e.kind].tone} ${e.done ? "line-through opacity-60" : ""} ${e.status === "pending" ? "border border-dashed border-current opacity-70" : ""}`}>
                            <div className="font-medium">{e.title}{e.status === "pending" && " · чекає"}</div>
                            <div className="opacity-80">{who(e.vehicle_id, e.driver_id)}</div>
                          </summary>
                          <div className="mt-1 space-y-2 rounded-md border border-zinc-200 bg-white p-2 text-xs">
                            {e.notes && <p className="text-zinc-600">{e.notes}</p>}
                            <form action={rescheduleEvent} className="flex flex-col gap-1">
                              <input type="hidden" name="id" value={e.id} />
                              <input type="date" name="starts_on" defaultValue={e.starts_on} className="field min-w-0 px-1.5 py-1 text-xs" required />
                              <PendingButton className="btn-ghost w-full px-2 py-1 text-xs">Перенести</PendingButton>
                            </form>
                            <form action={toggleEventDone}>
                              <input type="hidden" name="id" value={e.id} />
                              <button className="text-xs underline">{e.done ? "Позначити як не виконано" : "Виконано ✓"}</button>
                            </form>
                          </div>
                        </details>
                      </li>
                    ))
                  ),
                )}
                {dayDocs.map((doc) => (
                  <li key={doc.id} className="rounded-md bg-rose-50 px-1.5 py-1 text-xs text-rose-800">
                    <div className="font-medium">Кінець: {doc.doc_type}</div>
                    <div className="opacity-80">{who(doc.vehicle_id, doc.driver_id)}</div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {Object.values(EVENT_KIND).map((k) => <Badge key={k.label} tone={k.tone}>{k.label}</Badge>)}
        <Badge tone="bg-rose-50 text-rose-800">Кінець документа</Badge>
      </div>
    </>
  );
}
