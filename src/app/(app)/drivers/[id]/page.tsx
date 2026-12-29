import Link from "next/link";
import { PartnerMoney } from "@/components/owners";
import { notFound } from "next/navigation";
import { DocList } from "@/components/doc-list";
import { DocumentForm, EventForm } from "@/components/forms";
import { Badge, Card, DirectionDot, Disclosure, Empty, PageHeader } from "@/components/ui";
import { PayTab } from "@/components/pay-tab";
import { updateDriverStatus } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { History } from "@/components/history";
import { formatDate, vehicleName } from "@/lib/domain";
import { DRIVER_STATUS, EVENT_KIND } from "@/lib/labels";

export default async function DriverPage({ params, searchParams }: PageProps<"/drivers/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const d = await loadAll();
  const x = d.driverById.get(id);
  if (!x) notFound();

  const back = `/drivers/${x.id}`;
  const month = d.today.slice(0, 7);
  const vehicle = d.vehicles.find((v) => v.current_driver_id === x.id || v.second_driver_id === x.id);
  const partnerId = vehicle ? [vehicle.current_driver_id, vehicle.second_driver_id].find((p) => p && p !== x.id) : null;
  const docs = d.documents.filter((doc) => doc.driver_id === x.id);
  const events = d.events.filter((e) => e.driver_id === x.id).sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1));
  const tab = sp.tab === "pay" ? "pay" : "overview";
  const payMonth = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : month;

  return (
    <>
      <Link href="/drivers" className="mb-2 inline-block text-sm text-zinc-500 hover:underline">← Водії</Link>
      <PageHeader
        title={x.full_name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {x.phone && <a href={`tel:${x.phone.replace(/\s/g, "")}`} className="underline">{x.phone}</a>}
            <DirectionDot direction={x.direction_id ? d.directionById.get(x.direction_id) : undefined} />
          </span>
        }
        action={<Badge tone={DRIVER_STATUS[x.status].tone}>{DRIVER_STATUS[x.status].label}</Badge>}
      />

      <nav className="mb-5 flex gap-1 overflow-x-auto">
        {[["overview", "Огляд"], ["pay", "Рахунок і зарплата"]].map(([t, label]) => (
          <Link key={t} href={t === "overview" ? back : `${back}?tab=pay`} className={`whitespace-nowrap rounded-xl px-3.5 py-1.5 text-sm font-medium ${tab === t ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "pay" && (x.org_id ?? "main") !== d.me.org && <PartnerMoney org={x.org_id} d={d} back={`${back}?tab=pay`} />}
      {tab === "pay" && (x.org_id ?? "main") === d.me.org && <PayTab driverId={x.id} month={payMonth} />}

      {tab === "overview" && <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Документи">
            <DocList docs={docs} today={d.today} back={back} />
            <div className="mt-4">
              <Disclosure label="＋ Додати документ">
                <DocumentForm owner={`driver:${x.id}`} back={back} />
              </Disclosure>
            </div>
          </Card>

          <Card title="Відпустки, зміни, події">
            {events.length === 0 ? (
              <Empty>Подій немає</Empty>
            ) : (
              <ul className="divide-y divide-zinc-100 text-sm">
                {events.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      {e.title}
                      <span className="text-xs text-zinc-500"> · {formatDate(e.starts_on)}{e.ends_on && ` – ${formatDate(e.ends_on)}`}</span>
                      {e.notes && <div className="text-xs text-zinc-500">{e.notes}</div>}
                    </span>
                    <Badge tone={EVENT_KIND[e.kind].tone}>{EVENT_KIND[e.kind].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3">
              <Disclosure label="＋ Запланувати відпустку чи зміну">
                <EventForm vehicles={d.allVehicles} drivers={d.drivers} driverId={x.id} back={back} />
              </Disclosure>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Статус" action={<History entries={d.changeLog.filter((e) => e.entity === "driver" && e.entity_id === x.id)} />}>
            <form action={updateDriverStatus} className="flex gap-2">
              <input type="hidden" name="id" value={x.id} />
              <select name="status" defaultValue={x.status} className="field">
                {Object.entries(DRIVER_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
              </select>
              <button className="btn">OK</button>
            </form>
            <p className="mt-3 text-sm">
              {vehicle ? (
                <>
                  Зараз на фурі <Link href={`/fleet/${vehicle.id}`} className="font-medium underline">{vehicleName(vehicle)}</Link>
                  {partnerId && <span className="block text-zinc-500">в екіпажі з {d.driverById.get(partnerId)?.full_name}</span>}
                </>
              ) : (
                <span className="text-zinc-500">Зараз без фури</span>
              )}
            </p>
          </Card>
        </div>
      </div>}
    </>
  );
}
