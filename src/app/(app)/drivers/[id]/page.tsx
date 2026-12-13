import Link from "next/link";
import { notFound } from "next/navigation";
import { DocList } from "@/components/doc-list";
import { DocumentForm, EventForm } from "@/components/forms";
import { Badge, Card, DirectionDot, Disclosure, Empty, PageHeader } from "@/components/ui";
import { updateDriverStatus } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { History } from "@/components/history";
import { expenseTotal, formatDate, formatMoney, inMonth, vehicleName } from "@/lib/domain";
import { DRIVER_STATUS, EVENT_KIND, EXPENSE_CATEGORY } from "@/lib/labels";

export default async function DriverPage({ params }: PageProps<"/drivers/[id]">) {
  const { id } = await params;
  const d = await loadAll();
  const x = d.driverById.get(id);
  if (!x) notFound();

  const back = `/drivers/${x.id}`;
  const month = d.today.slice(0, 7);
  const vehicle = d.vehicles.find((v) => v.current_driver_id === x.id || v.second_driver_id === x.id);
  const partnerId = vehicle ? [vehicle.current_driver_id, vehicle.second_driver_id].find((p) => p && p !== x.id) : null;
  const docs = d.documents.filter((doc) => doc.driver_id === x.id);
  const deductions = d.expenses.filter((e) => e.driver_id === x.id && e.deduct_from_driver && inMonth(e.spent_on, month));
  const events = d.events.filter((e) => e.driver_id === x.id).sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1));
  const currency = x.direction_id ? d.directionById.get(x.direction_id)?.currency ?? "UAH" : "UAH";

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

      <div className="grid gap-4 lg:grid-cols-3">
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

          <Card title="Цей місяць">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-zinc-500">Зарплата</dt><dd>{x.pay_note ?? "—"}</dd></div>
              <div className="flex justify-between font-medium"><dt>Вирахувати</dt><dd className="tabular-nums">{formatMoney(expenseTotal(deductions), currency)}</dd></div>
            </dl>
            {deductions.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-zinc-500">
                {deductions.map((e) => (
                  <li key={e.id}>{EXPENSE_CATEGORY[e.category]}{e.description && `: ${e.description}`} — {formatMoney(e.amount, e.currency)}</li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
