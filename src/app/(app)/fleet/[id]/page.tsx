import Link from "next/link";
import { notFound } from "next/navigation";
import { DocList } from "@/components/doc-list";
import { DocumentForm, EventForm, ExpenseForm, MileageForm } from "@/components/forms";
import { Badge, Card, DirectionDot, Disclosure, Empty, PageHeader } from "@/components/ui";
import { updateVehicle } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { expenseTotal, formatDate, formatMoney, inMonth, revenueFor } from "@/lib/domain";
import { EVENT_KIND, EXPENSE_CATEGORY, VEHICLE_KIND, VEHICLE_STATUS } from "@/lib/labels";

export default async function VehiclePage({ params }: PageProps<"/fleet/[id]">) {
  const { id } = await params;
  const d = await loadAll();
  const v = d.vehicleById.get(id);
  if (!v) notFound();

  const back = `/fleet/${v.id}`;
  const direction = d.directionById.get(v.direction_id);
  const currency = direction?.currency ?? "UAH";
  const month = d.today.slice(0, 7);
  const docs = d.documents.filter((doc) => doc.vehicle_id === v.id);
  const expenses = d.expenses.filter((e) => e.vehicle_id === v.id).sort((a, b) => (a.spent_on < b.spent_on ? 1 : -1));
  const repairs = expenses.filter((e) => e.category === "repair" || e.category === "parts");
  const monthMileage = d.mileage.filter((m) => m.vehicle_id === v.id && inMonth(m.on_date, month));
  const km = monthMileage.reduce((s, m) => s + m.km, 0);
  const monthExpenses = expenses.filter((e) => inMonth(e.spent_on, month) && e.direction_id === v.direction_id);
  const revenue = revenueFor(monthMileage, d.kmRates);
  const spent = expenseTotal(monthExpenses);
  const events = d.events.filter((e) => e.vehicle_id === v.id).sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1));
  const toService = v.next_service_km != null && v.odometer_km != null ? v.next_service_km - v.odometer_km : null;

  return (
    <>
      <Link href="/fleet" className="mb-2 inline-block text-sm text-zinc-500 hover:underline">← Автопарк</Link>
      <PageHeader
        title={v.plate}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {v.make} {v.model} {v.year && `· ${v.year}`} · {VEHICLE_KIND[v.kind]}
            <DirectionDot direction={direction} />
          </span>
        }
        action={<Badge tone={VEHICLE_STATUS[v.status].tone}>{VEHICLE_STATUS[v.status].label}</Badge>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Документи">
            <DocList docs={docs} today={d.today} back={back} />
            <div className="mt-4">
              <Disclosure label="＋ Додати документ">
                <DocumentForm owner={`vehicle:${v.id}`} back={back} />
              </Disclosure>
            </div>
          </Card>

          <Card title="Ремонти">
            <p className="mb-3 text-xs text-zinc-500">
              Після підключення Carbook (етап 2) тут автоматично з’являться всі роботи з сервісу по цій машині.
            </p>
            {repairs.length === 0 ? (
              <Empty>Ремонтів ще не записано</Empty>
            ) : (
              <ul className="divide-y divide-zinc-100 text-sm">
                {repairs.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3 py-2">
                    <span>
                      {e.description ?? EXPENSE_CATEGORY[e.category]}
                      <span className="text-xs text-zinc-500"> · {formatDate(e.spent_on)}</span>
                    </span>
                    <span className="tabular-nums">{formatMoney(e.amount, e.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Витрати">
            {expenses.length === 0 ? (
              <Empty>Витрат ще немає</Empty>
            ) : (
              <ul className="max-h-80 divide-y divide-zinc-100 overflow-y-auto text-sm">
                {expenses.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3 py-2">
                    <span>
                      {EXPENSE_CATEGORY[e.category]}
                      {e.description && <span className="text-zinc-500"> · {e.description}</span>}
                      <span className="text-xs text-zinc-500"> · {formatDate(e.spent_on)}</span>
                      {e.deduct_from_driver && <Badge tone="ml-1 bg-amber-100 text-amber-800">з водія</Badge>}
                    </span>
                    <span className="tabular-nums">{formatMoney(e.amount, e.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 space-y-3">
              <Disclosure label="＋ Додати витрату">
                <ExpenseForm vehicles={[]} directions={d.directions} vehicleId={v.id} back={back} />
              </Disclosure>
              <Disclosure label="＋ Додати пробіг">
                <MileageForm vehicles={[]} vehicleId={v.id} back={back} />
              </Disclosure>
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Цей місяць">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-zinc-500">Пробіг</dt><dd className="tabular-nums">{km.toLocaleString("uk-UA")} км</dd></div>
              <div className="flex justify-between"><dt className="text-zinc-500">Дохід</dt><dd className="tabular-nums">{formatMoney(revenue, currency)}</dd></div>
              <div className="flex justify-between"><dt className="text-zinc-500">Витрати</dt><dd className="tabular-nums">{formatMoney(spent, currency)}</dd></div>
              <div className="flex justify-between border-t border-zinc-100 pt-1.5 font-medium"><dt>Прибуток</dt><dd className="tabular-nums">{formatMoney(revenue - spent, currency)}</dd></div>
              <div className="flex justify-between text-xs text-zinc-500"><dt>На 1 км</dt><dd className="tabular-nums">{km ? `${((revenue - spent) / km).toFixed(2)} ${currency}` : "—"}</dd></div>
            </dl>
          </Card>

          <Card title="Стан і водій">
            <form action={updateVehicle} className="space-y-3">
              <input type="hidden" name="id" value={v.id} />
              <div>
                <label className="label">Статус</label>
                <select name="status" defaultValue={v.status} className="field">
                  {Object.entries(VEHICLE_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Водій</label>
                <select name="current_driver_id" defaultValue={v.current_driver_id ?? ""} className="field">
                  <option value="">— немає —</option>
                  {d.drivers.map((dr) => <option key={dr.id} value={dr.id}>{dr.full_name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Пробіг, км</label>
                  <input name="odometer_km" defaultValue={v.odometer_km ?? ""} inputMode="numeric" className="field" />
                </div>
                <div>
                  <label className="label">Наступне ТО, км</label>
                  <input name="next_service_km" defaultValue={v.next_service_km ?? ""} inputMode="numeric" className="field" />
                </div>
              </div>
              {toService != null && (
                <p className={`text-xs ${toService <= 2000 ? "font-medium text-orange-700" : "text-zinc-500"}`}>
                  До ТО: {toService.toLocaleString("uk-UA")} км
                </p>
              )}
              <div>
                <label className="label">Напрямок</label>
                <select name="direction_id" defaultValue={v.direction_id} className="field">
                  {d.directions.map((dir) => <option key={dir.id} value={dir.id}>{dir.name}</option>)}
                </select>
                <p className="mt-1 text-xs text-zinc-500">Стара історія залишиться у попередньому напрямку.</p>
              </div>
              <button className="btn w-full">Зберегти</button>
            </form>
          </Card>

          <Card title="Дані">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-zinc-500">VIN</dt><dd className="truncate font-mono text-xs">{v.vin ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-zinc-500">Рік</dt><dd>{v.year ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-zinc-500">Короткий номер</dt><dd>{v.short_code ?? "—"}</dd></div>
            </dl>
          </Card>

          <Card title="Календар">
            {events.length === 0 ? (
              <Empty>Подій немає</Empty>
            ) : (
              <ul className="space-y-2 text-sm">
                {events.slice(0, 6).map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2">
                    <span className={e.done ? "text-zinc-400 line-through" : ""}>
                      {e.title} <span className="text-xs text-zinc-500">· {formatDate(e.starts_on)}</span>
                    </span>
                    <Badge tone={EVENT_KIND[e.kind].tone}>{EVENT_KIND[e.kind].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-3">
              <Disclosure label="＋ Запланувати">
                <EventForm vehicles={d.vehicles} drivers={d.drivers} vehicleId={v.id} back={back} />
              </Disclosure>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
