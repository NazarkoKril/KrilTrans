import Link from "next/link";
import { Badge, Card, Empty, ExpiryBadge, PageHeader, Stat } from "@/components/ui";
import { loadAll } from "@/lib/data";
import {
  addDays,
  daysBetween,
  eventsBetween,
  expenseTotal,
  formatDate,
  formatMoney,
  inDirection,
  inMonth,
  revenueFor,
} from "@/lib/domain";
import { EVENT_KIND, VEHICLE_STATUS } from "@/lib/labels";
import type { VehicleStatus } from "@/lib/types";

export default async function TodayPage() {
  const d = await loadAll();
  const vehicles = inDirection(d.vehicles, d.direction);
  const vehicleIds = new Set(vehicles.map((v) => v.id));
  const drivers = d.direction === "all" ? d.drivers : d.drivers.filter((x) => x.direction_id === d.direction);
  const driverIds = new Set(drivers.map((x) => x.id));

  // Документи, що потребують уваги: прострочені або закінчуються за 14 днів.
  const docs = d.documents
    .filter((doc) => !doc.archived_at && doc.expires_on)
    .filter((doc) => (doc.vehicle_id ? vehicleIds.has(doc.vehicle_id) : driverIds.has(doc.driver_id!)))
    .filter((doc) => daysBetween(d.today, doc.expires_on!) <= 14)
    .sort((a, b) => (a.expires_on! < b.expires_on! ? -1 : 1));

  const events = eventsBetween(d.events, d.today, addDays(d.today, 7))
    .filter((e) => !e.done)
    .filter((e) => (e.vehicle_id ? vehicleIds.has(e.vehicle_id) : e.driver_id ? driverIds.has(e.driver_id) : true));

  const noDriver = vehicles.filter((v) => !v.current_driver_id && v.status !== "inactive");
  const serviceSoon = vehicles.filter(
    (v) => v.odometer_km != null && v.next_service_km != null && v.next_service_km - v.odometer_km <= 2000,
  );

  const byStatus = new Map<VehicleStatus, number>();
  vehicles.forEach((v) => byStatus.set(v.status, (byStatus.get(v.status) ?? 0) + 1));

  // Гроші за місяць показуємо лише для одного напрямку, щоб не змішувати валюти.
  const month = d.today.slice(0, 7);
  const dir = d.direction === "all" ? null : d.directionById.get(d.direction);
  const monthMileage = inDirection(d.mileage, d.direction).filter((m) => inMonth(m.on_date, month));
  const km = monthMileage.reduce((s, m) => s + m.km, 0);

  const ownerName = (doc: (typeof docs)[number]) =>
    doc.vehicle_id ? d.vehicleById.get(doc.vehicle_id)?.plate : d.driverById.get(doc.driver_id!)?.full_name;
  const ownerHref = (doc: (typeof docs)[number]) =>
    doc.vehicle_id ? `/fleet/${doc.vehicle_id}` : `/drivers/${doc.driver_id}`;

  return (
    <>
      <PageHeader title="Сьогодні" subtitle={formatDate(d.today)} />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Фури" value={vehicles.length} hint={`${byStatus.get("on_trip") ?? 0} в рейсі`} href="/fleet" />
        <Stat label="Документи до 14 днів" value={docs.length} hint={`${docs.filter((x) => x.expires_on! < d.today).length} прострочено`} href="/documents?filter=attention" />
        <Stat label="Пробіг за місяць" value={`${km.toLocaleString("uk-UA")} км`} href="/routes" />
        {dir ? (
          <Stat
            label="Дохід − витрати за місяць"
            value={formatMoney(
              revenueFor(monthMileage, d.kmRates) -
                expenseTotal(inDirection(d.expenses, d.direction).filter((e) => inMonth(e.spent_on, month))),
              dir.currency,
            )}
            href="/expenses"
          />
        ) : (
          <Stat label="Водії" value={drivers.length} hint={`${drivers.filter((x) => x.status === "vacation").length} у відпустці`} href="/drivers" />
        )}
      </div>

      <div className="mb-5 flex flex-wrap gap-2">
        {(Object.keys(VEHICLE_STATUS) as VehicleStatus[]).map((s) => (
          <Link key={s} href={`/fleet?status=${s}`}>
            <Badge tone={VEHICLE_STATUS[s].tone}>
              {VEHICLE_STATUS[s].label}: {byStatus.get(s) ?? 0}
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
              {docs.slice(0, 10).map((doc) => (
                <li key={doc.id} className="flex items-center justify-between gap-3 py-2 text-sm">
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
                <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium">
                      {e.title}
                      {e.vehicle_id && <span className="text-zinc-500"> · {d.vehicleById.get(e.vehicle_id)?.plate}</span>}
                      {!e.vehicle_id && e.driver_id && <span className="text-zinc-500"> · {d.driverById.get(e.driver_id)?.full_name}</span>}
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

        <Card title="Фури без водія">
          {noDriver.length === 0 ? (
            <Empty>На всіх фурах є водій</Empty>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {noDriver.map((v) => (
                <li key={v.id}>
                  <Link href={`/fleet/${v.id}`} className="btn-ghost">{v.plate}</Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Скоро ТО (до 2 000 км)">
          {serviceSoon.length === 0 ? (
            <Empty>Найближчим часом ТО не потрібне</Empty>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {serviceSoon.map((v) => (
                <li key={v.id} className="flex items-center justify-between py-2 text-sm">
                  <Link href={`/fleet/${v.id}`} className="font-medium hover:underline">{v.plate}</Link>
                  <span className="tabular-nums text-zinc-600">
                    ще {(v.next_service_km! - v.odometer_km!).toLocaleString("uk-UA")} км
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
