import Link from "next/link";
import { Badge, Card, Empty, ExpiryBadge, Stat } from "@/components/ui";
import { Bars, Line } from "@/components/charts";
import { LiveTruck } from "@/components/live-truck";
import { weekly } from "@/lib/weekly";
import { Plate } from "@/components/vehicle";
import { buildAlerts, debtsBySupplier, findDuplicates } from "@/lib/alerts";
import { loadAll } from "@/lib/data";
import { addDays, daysBetween, eventsBetween, formatDate, inDirection, serviceQueue, vehicleName } from "@/lib/domain";
import { EVENT_KIND, VEHICLE_STATUS } from "@/lib/labels";
import type { VehicleStatus } from "@/lib/types";

const WEEKDAY = new Intl.DateTimeFormat("uk-UA", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export default async function TodayPage() {
  const d = await loadAll();
  const trucks = inDirection(d.vehicles, d.direction);
  const trailers = inDirection(d.trailers, d.direction);
  const unitIds = new Set([...trucks, ...trailers].map((v) => v.id));
  const drivers = d.direction === "all" ? d.drivers : d.drivers.filter((x) => x.direction_id === d.direction);
  const inDir = (dir: string | null) => d.direction === "all" || dir === d.direction;
  const driverIds = new Set(drivers.map((x) => x.id));

  // Документи, що потребують уваги: прострочені або закінчуються за 14 днів.
  const docs = d.documents
    .filter((doc) => !doc.archived_at && doc.expires_on)
    .filter((doc) => (doc.vehicle_id ? unitIds.has(doc.vehicle_id) : driverIds.has(doc.driver_id!)))
    .filter((doc) => daysBetween(d.today, doc.expires_on!) <= 14)
    .sort((a, b) => (a.expires_on! < b.expires_on! ? -1 : 1));
  const expired = docs.filter((x) => x.expires_on! < d.today).length;
  const week = docs.filter((x) => x.expires_on! >= d.today && daysBetween(d.today, x.expires_on!) <= 7).length;

  const events = eventsBetween(d.events, d.today, addDays(d.today, 7))
    .filter((e) => !e.done)
    .filter((e) => (e.vehicle_id ? unitIds.has(e.vehicle_id) : e.driver_id ? driverIds.has(e.driver_id) : true));

  const noDriver = trucks.filter((v) => !v.current_driver_id && v.status !== "inactive");
  const noTrailer = trucks.filter((v) => !v.trailer_id && v.status !== "inactive");
  const service = serviceQueue(trucks);

  const byStatus = new Map<VehicleStatus, number>();
  trucks.forEach((v) => byStatus.set(v.status, (byStatus.get(v.status) ?? 0) + 1));

  const ownerName = (doc: (typeof docs)[number]) =>
    doc.vehicle_id ? vehicleName(d.vehicleById.get(doc.vehicle_id)) : d.driverById.get(doc.driver_id!)?.full_name;
  const ownerHref = (doc: (typeof docs)[number]) =>
    doc.vehicle_id ? `/fleet/${doc.vehicle_id}` : `/drivers/${doc.driver_id}`;

  const alerts = [
    { n: expired, label: "прострочених документів", tone: "bg-rose-600 text-white", href: "/documents?filter=attention" },
    { n: week, label: "документів закінчуються за 7 днів", tone: "bg-rose-100 text-rose-900", href: "/documents?filter=attention" },
    { n: service.filter((s) => s.left <= 1000).length, label: "фур: ТО менше ніж за 1 000 км", tone: "bg-orange-100 text-orange-900", href: "#to" },
    { n: d.acts.filter((a) => a.status === "review").length, label: "актів треба перевірити", tone: "bg-violet-100 text-violet-900", href: "/expenses#acts" },
    { n: d.inbox.filter((m) => m.status === "review").length, label: "листів з пошти треба рознести", tone: "bg-sky-100 text-sky-900", href: "/inbox" },
    { n: findDuplicates(d.expenses).length, label: "можливих дублів чеків", tone: "bg-orange-100 text-orange-900", href: "/alerts#dup" },
    { n: debtsBySupplier(d.expenses).length, label: "неоплачених рахунків СТО", tone: "bg-rose-50 text-rose-900", href: "/expenses#debts" },
    { n: noDriver.length, label: "фур без водія", tone: "bg-amber-100 text-amber-900", href: "/fleet" },
  ].filter((a) => a.n > 0);
  const total = buildAlerts(d).filter((a) => a.level !== "info").length;

  return (
    <>
      <section className="mb-6">
        <p className="text-sm text-zinc-500 first-letter:uppercase">{WEEKDAY.format(new Date(`${d.today}T00:00:00Z`))}</p>
        <h1 className="mt-1 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">
          {total === 0 ? "Усе під контролем" : <Link href="/alerts" className="hover:underline">{`${total} речей потребують уваги`}</Link>}
        </h1>
        <div className="stagger mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Фур", value: trucks.length, hint: `${byStatus.get("on_trip") ?? 0} в рейсі`, href: "/fleet" },
            { label: "Причепів", value: trailers.length, hint: `${trailers.filter((t) => !d.truckByTrailer.has(t.id)).length} вільних`, href: "/fleet" },
            { label: "Водіїв", value: drivers.length, hint: `${drivers.filter((x) => x.status === "vacation").length} у відпустці`, href: "/drivers" },
            { label: "Подій за тиждень", value: events.length, hint: "ремонти, ТО, зміни", href: "/calendar" },
          ].map((s, i) => (
            <Stat key={s.label} label={s.label} value={s.value} hint={s.hint} href={s.href} dark={i === 0} />
          ))}
        </div>
      </section>

      <div className="mb-6">
        <LiveTruck />
      </div>

      <div className="stagger mb-6 grid gap-4 lg:grid-cols-2">
        <Card title="Витрати по тижнях" action={<Link href="/expenses" className="text-xs text-zinc-500 underline">усі витрати</Link>}>
          <Bars data={weekly(d.expenses.filter((e) => inDir(e.direction_id) && (e.currency ?? "UAH") === "UAH"), (e) => e.spent_on, (e) => e.amount, d.today)} unit="₴" />
        </Card>
        <Card title="Кілометри по тижнях" action={<Link href="/fleet" className="text-xs text-zinc-500 underline">автопарк</Link>}>
          <Line data={weekly(d.income.filter((x) => inDir(x.direction_id)), (x) => x.period_to, (x) => x.km, d.today)} unit="км" />
        </Card>
      </div>

      {alerts.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {alerts.map((a) => (
            <Link key={a.label} href={a.href} className={`rounded-2xl px-4 py-2.5 text-sm font-medium transition hover:opacity-90 ${a.tone}`}>
              <b className="text-base tabular-nums">{a.n}</b> {a.label}
            </Link>
          ))}
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-2">
        {(Object.keys(VEHICLE_STATUS) as VehicleStatus[]).map((s) => (
          <Link key={s} href={`/fleet?status=${s}`}>
            <Badge tone={`${VEHICLE_STATUS[s].tone} px-3 py-1 text-sm`}>
              {VEHICLE_STATUS[s].label}: <b className="ml-1">{byStatus.get(s) ?? 0}</b>
            </Badge>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Документи, що закінчуються" action={<Link href="/documents" className="text-xs text-zinc-500 underline">усі</Link>}>
          {docs.length === 0 ? (
            <Empty>Усі документи в порядку</Empty>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {docs.slice(0, 8).map((doc) => (
                <li key={doc.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <Link href={ownerHref(doc)} className="font-medium hover:underline">{ownerName(doc)}</Link>
                    <div className="truncate text-xs text-zinc-500">{doc.doc_type} · до {formatDate(doc.expires_on)}</div>
                  </div>
                  <ExpiryBadge date={doc.expires_on} today={d.today} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Найближчі 7 днів" action={<Link href="/calendar" className="text-xs text-zinc-500 underline">календар</Link>}>
          {events.length === 0 ? (
            <Empty>Нічого не заплановано</Empty>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {events.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {e.title}
                      {e.vehicle_id && <span className="font-normal text-zinc-500"> · {vehicleName(d.vehicleById.get(e.vehicle_id))}</span>}
                      {!e.vehicle_id && e.driver_id && <span className="font-normal text-zinc-500"> · {d.driverById.get(e.driver_id)?.full_name}</span>}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {formatDate(e.starts_on)}
                      {e.ends_on && ` – ${formatDate(e.ends_on)}`}
                      {e.original_starts_on && <span className="text-amber-700"> · перенесено з {formatDate(e.original_starts_on)}</span>}
                    </div>
                  </div>
                  <Badge tone={EVENT_KIND[e.kind].tone}>{EVENT_KIND[e.kind].label}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Скоро ТО: від найтерміновішого" className="scroll-mt-24" >
          <div id="to" />
          {service.length === 0 ? (
            <Empty>Найближчим часом ТО не потрібне</Empty>
          ) : (
            <ul className="space-y-2.5">
              {service.map(({ vehicle: v, left }) => (
                <li key={v.id} className="text-sm">
                  <div className="flex items-center justify-between">
                    <Plate vehicle={v} />
                    <span className={`font-semibold tabular-nums ${left <= 500 ? "text-rose-600" : left <= 1000 ? "text-orange-600" : "text-zinc-600"}`}>
                      {left <= 0 ? `прострочено на ${(-left).toLocaleString("uk-UA")} км` : `${left.toLocaleString("uk-UA")} км`}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className={`h-full rounded-full ${left <= 500 ? "bg-rose-500" : left <= 1000 ? "bg-orange-400" : "bg-zinc-400"}`}
                      style={{ width: `${Math.max(4, 100 - (Math.max(left, 0) / 2000) * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-zinc-500">Залишок рахується від пробігу на одометрі, який ви вносите в картці фури.</p>
        </Card>

        <Card title="Без екіпажу чи причепа">
          {noDriver.length === 0 && noTrailer.length === 0 ? (
            <Empty>На всіх фурах є водій і причіп</Empty>
          ) : (
            <div className="space-y-3 text-sm">
              {noDriver.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs text-zinc-500">Без водія</div>
                  <div className="flex flex-wrap gap-2">{noDriver.map((v) => <Link key={v.id} href={`/fleet/${v.id}`} className="btn-ghost">{vehicleName(v)}</Link>)}</div>
                </div>
              )}
              {noTrailer.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs text-zinc-500">Без причепа</div>
                  <div className="flex flex-wrap gap-2">{noTrailer.map((v) => <Link key={v.id} href={`/fleet/${v.id}`} className="btn-ghost">{vehicleName(v)}</Link>)}</div>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
