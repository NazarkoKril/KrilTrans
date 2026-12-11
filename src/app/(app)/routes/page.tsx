import Link from "next/link";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { loadAll } from "@/lib/data";
import { expenseTotal, formatMoney, inMonth, rateOn, revenueFor } from "@/lib/domain";
import { VEHICLE_STATUS } from "@/lib/labels";

/** Дошка напрямку: усі фури напрямку, хто на них, статус, пробіг і гроші за місяць. */
export default async function RoutesPage() {
  const d = await loadAll();
  const month = d.today.slice(0, 7);
  const shown = d.direction === "all" ? d.directions : d.directions.filter((x) => x.id === d.direction);

  return (
    <>
      <PageHeader
        title="Напрямки"
        subtitle="Кожна фура належить одному напрямку, тому гроші й пробіг не змішуються"
      />
      <div className="space-y-6">
        {shown.map((dir) => {
          const vehicles = d.vehicles.filter((v) => v.direction_id === dir.id);
          const rate = rateOn(d.kmRates, dir.id, "", d.today);
          const mileage = d.mileage.filter((m) => m.direction_id === dir.id && inMonth(m.on_date, month));
          const expenses = d.expenses.filter((e) => e.direction_id === dir.id && inMonth(e.spent_on, month));
          const revenue = revenueFor(mileage, d.kmRates);
          const spent = expenseTotal(expenses);
          return (
            <section key={dir.id}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                  <span className="size-3 rounded-full" style={{ background: dir.color }} />
                  {dir.name}
                  <span className="text-sm font-normal text-zinc-500">· {vehicles.length} фур</span>
                </h2>
                <div className="flex flex-wrap gap-4 text-sm text-zinc-600">
                  <span>Ставка: <b>{rate ? `${rate.rate_per_km} ${dir.currency}/км` : "не задано"}</b></span>
                  <span>Дохід за місяць: <b>{formatMoney(revenue, dir.currency)}</b></span>
                  <span>Витрати: <b>{formatMoney(spent, dir.currency)}</b></span>
                </div>
              </div>
              {vehicles.length === 0 ? (
                <Empty>У цьому напрямку ще немає фур. Перевести фуру можна в її картці.</Empty>
              ) : (
                <Card className="overflow-x-auto p-0">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
                      <tr>
                        <th className="px-4 py-2 font-medium">Фура</th>
                        <th className="px-4 py-2 font-medium">Водій</th>
                        <th className="px-4 py-2 font-medium">Статус</th>
                        <th className="px-4 py-2 text-right font-medium">Км за місяць</th>
                        <th className="px-4 py-2 text-right font-medium">Дохід</th>
                        <th className="px-4 py-2 text-right font-medium">Витрати</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {vehicles.map((v) => {
                        const vm = mileage.filter((m) => m.vehicle_id === v.id);
                        const driver = v.current_driver_id ? d.driverById.get(v.current_driver_id) : null;
                        return (
                          <tr key={v.id} className="hover:bg-zinc-50">
                            <td className="px-4 py-2.5">
                              <Link href={`/fleet/${v.id}`} className="font-medium hover:underline">{v.plate}</Link>
                              <div className="text-xs text-zinc-500">{v.make} {v.model}</div>
                            </td>
                            <td className="px-4 py-2.5">
                              {driver ? (
                                <Link href={`/drivers/${driver.id}`} className="hover:underline">{driver.full_name}</Link>
                              ) : (
                                <span className="text-rose-600">немає водія</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <Badge tone={VEHICLE_STATUS[v.status].tone}>{VEHICLE_STATUS[v.status].label}</Badge>
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{vm.reduce((s, m) => s + m.km, 0).toLocaleString("uk-UA")}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(revenueFor(vm, d.kmRates), dir.currency)}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{formatMoney(expenseTotal(expenses.filter((e) => e.vehicle_id === v.id)), dir.currency)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Card>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
