import Link from "next/link";
import { ExpenseForm, MileageForm } from "@/components/forms";
import { Badge, Card, Disclosure, Empty, PageHeader } from "@/components/ui";
import { setKmRate } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { expenseTotal, formatDate, formatMoney, inMonth, rateOn, revenueFor, sumBy } from "@/lib/domain";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import type { ExpenseCategory } from "@/lib/types";

const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });

function shiftMonth(m: string, delta: number) {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const sp = await searchParams;
  const d = await loadAll();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : d.today.slice(0, 7);
  const shown = d.direction === "all" ? d.directions : d.directions.filter((x) => x.id === d.direction);

  return (
    <>
      <PageHeader
        title="Витрати і дохід"
        subtitle={
          <span className="flex items-center gap-3">
            <Link href={`/expenses?month=${shiftMonth(month, -1)}`} className="underline">←</Link>
            <span className="capitalize">{monthName(month)}</span>
            <Link href={`/expenses?month=${shiftMonth(month, 1)}`} className="underline">→</Link>
          </span>
        }
      />

      <div className="mb-5 grid gap-3 md:grid-cols-2">
        <Disclosure label="＋ Додати витрату">
          <ExpenseForm vehicles={d.vehicles} directions={d.directions} back="/expenses" />
        </Disclosure>
        <Disclosure label="＋ Додати пробіг">
          <MileageForm vehicles={d.vehicles} back="/expenses" />
        </Disclosure>
      </div>

      <div className="space-y-8">
        {shown.map((dir) => {
          const expenses = d.expenses.filter((e) => e.direction_id === dir.id && inMonth(e.spent_on, month));
          const mileage = d.mileage.filter((m) => m.direction_id === dir.id && inMonth(m.on_date, month));
          const revenue = revenueFor(mileage, d.kmRates);
          const spent = expenseTotal(expenses);
          const km = mileage.reduce((s, m) => s + m.km, 0);
          const byCategory = sumBy(expenses, (e) => e.category, (e) => Number(e.amount));
          const vehicles = d.vehicles.filter((v) => v.direction_id === dir.id || expenses.some((e) => e.vehicle_id === v.id));
          const rate = rateOn(d.kmRates, dir.id, "", d.today);
          const maxCat = Math.max(1, ...byCategory.values());

          return (
            <section key={dir.id}>
              <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
                <span className="size-3 rounded-full" style={{ background: dir.color }} />
                {dir.name}
              </h2>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Card><div className="text-xs text-zinc-500">Дохід</div><div className="text-xl font-semibold tabular-nums">{formatMoney(revenue, dir.currency)}</div><div className="text-xs text-zinc-500">{km.toLocaleString("uk-UA")} км</div></Card>
                <Card><div className="text-xs text-zinc-500">Витрати</div><div className="text-xl font-semibold tabular-nums">{formatMoney(spent, dir.currency)}</div></Card>
                <Card><div className="text-xs text-zinc-500">Прибуток</div><div className={`text-xl font-semibold tabular-nums ${revenue - spent < 0 ? "text-rose-700" : "text-emerald-700"}`}>{formatMoney(revenue - spent, dir.currency)}</div></Card>
                <Card><div className="text-xs text-zinc-500">Прибуток на 1 км</div><div className="text-xl font-semibold tabular-nums">{km ? `${((revenue - spent) / km).toFixed(2)}` : "—"}</div><div className="text-xs text-zinc-500">{dir.currency}/км</div></Card>
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <Card title="По категоріях">
                  {byCategory.size === 0 ? (
                    <Empty>Витрат немає</Empty>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {[...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([cat, sum]) => (
                        <li key={cat}>
                          <div className="flex justify-between"><span>{EXPENSE_CATEGORY[cat as ExpenseCategory]}</span><span className="tabular-nums">{formatMoney(sum, dir.currency)}</span></div>
                          <div className="mt-1 h-1.5 rounded-full bg-zinc-100"><div className="h-1.5 rounded-full bg-zinc-800" style={{ width: `${(sum / maxCat) * 100}%` }} /></div>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form action={setKmRate} className="mt-5 space-y-2 border-t border-zinc-100 pt-4">
                    <input type="hidden" name="direction_id" value={dir.id} />
                    <div className="text-xs text-zinc-500">
                      Ставка зараз: <b>{rate ? `${rate.rate_per_km} ${dir.currency}/км` : "не задано"}</b>
                      {rate && ` з ${formatDate(rate.valid_from)}`}
                    </div>
                    <div className="flex gap-2">
                      <input name="rate_per_km" inputMode="decimal" placeholder="Нова ставка" className="field" required />
                      <input name="valid_from" type="date" className="field" title="Діє з" />
                    </div>
                    <button className="btn-ghost w-full">Змінити ставку</button>
                    <p className="text-[11px] text-zinc-500">Стара ставка лишається для минулих днів, тож звіти не зміняться.</p>
                  </form>
                </Card>

                <Card title="По фурах" className="overflow-x-auto lg:col-span-2">
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="text-left text-xs text-zinc-500">
                      <tr><th className="py-1 font-medium">Фура</th><th className="py-1 text-right font-medium">Км</th><th className="py-1 text-right font-medium">Дохід</th><th className="py-1 text-right font-medium">Витрати</th><th className="py-1 text-right font-medium">Прибуток</th></tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {vehicles.map((v) => {
                        const vm = mileage.filter((m) => m.vehicle_id === v.id);
                        const r = revenueFor(vm, d.kmRates);
                        const s = expenseTotal(expenses.filter((e) => e.vehicle_id === v.id));
                        return (
                          <tr key={v.id}>
                            <td className="py-2"><Link href={`/fleet/${v.id}`} className="font-medium hover:underline">{v.plate}</Link></td>
                            <td className="py-2 text-right tabular-nums">{vm.reduce((a, m) => a + m.km, 0).toLocaleString("uk-UA")}</td>
                            <td className="py-2 text-right tabular-nums">{formatMoney(r, dir.currency)}</td>
                            <td className="py-2 text-right tabular-nums">{formatMoney(s, dir.currency)}</td>
                            <td className={`py-2 text-right font-medium tabular-nums ${r - s < 0 ? "text-rose-700" : ""}`}>{formatMoney(r - s, dir.currency)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </Card>
              </div>

              <Card title="Останні витрати" className="mt-4">
                {expenses.length === 0 ? (
                  <Empty>Витрат за цей місяць немає</Empty>
                ) : (
                  <ul className="max-h-96 divide-y divide-zinc-100 overflow-y-auto text-sm">
                    {expenses.sort((a, b) => (a.spent_on < b.spent_on ? 1 : -1)).map((e) => (
                      <li key={e.id} className="flex justify-between gap-3 py-2">
                        <span>
                          <span className="text-xs text-zinc-500">{formatDate(e.spent_on)} · </span>
                          {e.vehicle_id ? d.vehicleById.get(e.vehicle_id)?.plate : "загальні"} · {EXPENSE_CATEGORY[e.category]}
                          {e.description && <span className="text-zinc-500"> · {e.description}</span>}
                          {e.deduct_from_driver && <Badge tone="ml-1 bg-amber-100 text-amber-800">з водія</Badge>}
                        </span>
                        <span className="tabular-nums">{formatMoney(e.amount, e.currency)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </section>
          );
        })}
      </div>
    </>
  );
}
