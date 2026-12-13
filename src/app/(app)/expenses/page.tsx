import Link from "next/link";
import { ActItem, ActUpload } from "@/components/acts";
import { ExpenseForm, IncomeForm, RateForm } from "@/components/forms";
import { History } from "@/components/history";
import { Badge, Card, Disclosure, Empty, PageHeader } from "@/components/ui";
import { Plate } from "@/components/vehicle";
import { loadAll } from "@/lib/data";
import { expenseTotal, formatDate, formatMoney, inMonth, rateOn, revenueFor, vehicleName } from "@/lib/domain";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import type { Expense } from "@/lib/types";

const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });

function shiftMonth(m: string, delta: number) {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

const isFuel = (e: Expense) => e.category === "fuel";
const isRepair = (e: Expense) => e.category === "repair" || e.category === "parts" || e.category === "tires";

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const sp = await searchParams;
  const d = await loadAll();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : d.today.slice(0, 7);
  const shown = d.direction === "all" ? d.directions : d.directions.filter((x) => x.id === d.direction);
  const highlight = typeof sp.act === "string" ? sp.act : null;
  const back = `/expenses?month=${month}`;
  const visible = (dir: string | null) => d.direction === "all" || dir === null || dir === d.direction;
  const review = d.acts.filter((a) => a.status === "review" && visible(a.direction_id));
  const monthActs = d.acts.filter((a) => a.status !== "review" && visible(a.direction_id) && a.period_to && inMonth(a.period_to, month));
  const linesOf = (id: string) => d.actLines.filter((l) => l.act_id === id);

  return (
    <>
      <PageHeader
        title="Гроші"
        subtitle={
          <span className="flex items-center gap-3">
            <Link href={`/expenses?month=${shiftMonth(month, -1)}`} className="btn-ghost px-2 py-0.5">←</Link>
            <span className="font-medium capitalize text-zinc-800">{monthName(month)}</span>
            <Link href={`/expenses?month=${shiftMonth(month, 1)}`} className="btn-ghost px-2 py-0.5">→</Link>
          </span>
        }
      />

      <div className="mb-6 grid gap-3 md:grid-cols-2">
        <Disclosure label="＋ Внести дохід вручну (якщо акту немає)">
          <IncomeForm vehicles={d.vehicles} back="/expenses" />
        </Disclosure>
        <Disclosure label="＋ Внести витрату">
          <ExpenseForm vehicles={d.allVehicles} directions={d.directions} back="/expenses" />
        </Disclosure>
      </div>

      <section id="acts" className="tile mb-8 min-w-0 scroll-mt-24 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Акти від замовника</h2>
            <p className="text-xs text-zinc-500">
              Акти приходять з пошти самі: програма знаходить фуру за номером, перевіряє суми й ставку і зараховує дохід.
              Можна завантажити й вручну (Excel).
            </p>
          </div>
          <ActUpload back={back} />
        </div>
        {review.length > 0 && (
          <div className="mb-4 rounded-2xl bg-amber-50/60 p-3">
            <h3 className="mb-1 text-sm font-semibold text-amber-900">Потрібно перевірити: {review.length}</h3>
            {review.map((a) => (
              <ActItem key={a.id} act={a} lines={linesOf(a.id)} vehicles={d.vehicles} back={back} open />
            ))}
          </div>
        )}
        <h3 className="text-sm font-medium text-zinc-500">
          За {monthName(month)}: {monthActs.length} актів
        </h3>
        {monthActs.length === 0 ? (
          <Empty>Актів за цей місяць ще немає</Empty>
        ) : (
          <div>
            {monthActs.map((a) => (
              <ActItem key={a.id} act={a} lines={linesOf(a.id)} vehicles={d.vehicles} back={back} open={a.id === highlight} />
            ))}
          </div>
        )}
      </section>

      <div className="space-y-10">
        {shown.map((dir) => {
          const cur = dir.currency;
          const expenses = d.expenses.filter((e) => e.direction_id === dir.id && inMonth(e.spent_on, month));
          const income = d.income.filter((x) => x.direction_id === dir.id && inMonth(x.period_to, month));
          const revenue = revenueFor(income, d.kmRates);
          const spent = expenseTotal(expenses);
          const km = income.reduce((s, x) => s + x.km, 0);
          const fromActs = income.filter((x) => x.act_id).length;
          const estimated = income.filter((x) => x.amount == null).length;
          const trucks = d.vehicles.filter((v) => v.direction_id === dir.id || expenses.some((e) => e.vehicle_id === v.id));
          const generalRate = rateOn(d.kmRates, dir.id, "", d.today);
          const ownRates = d.vehicles
            .filter((v) => v.direction_id === dir.id)
            .map((v) => ({ v, r: rateOn(d.kmRates, dir.id, v.id, d.today) }))
            .filter(({ r }) => r && r.vehicle_id);

          const rows = trucks.map((v) => {
            const vi = income.filter((x) => x.vehicle_id === v.id);
            const ve = expenses.filter((e) => e.vehicle_id === v.id || (e.vehicle_id && e.vehicle_id === v.trailer_id));
            const r = revenueFor(vi, d.kmRates);
            const fuel = expenseTotal(ve.filter(isFuel));
            const repair = expenseTotal(ve.filter(isRepair));
            const other = expenseTotal(ve.filter((e) => !isFuel(e) && !isRepair(e)));
            return { v, km: vi.reduce((s, x) => s + x.km, 0), r, fuel, repair, other, profit: r - fuel - repair - other };
          });
          // Витрати причепа йдуть у рядок фури, до якої він прикріплений; решта — загальні.
          const assigned = new Set(trucks.flatMap((v) => [v.id, v.trailer_id].filter(Boolean)));
          const general = expenses.filter((e) => !e.vehicle_id || !assigned.has(e.vehicle_id));
          const totals = rows.reduce(
            (t, x) => ({ km: t.km + x.km, r: t.r + x.r, fuel: t.fuel + x.fuel, repair: t.repair + x.repair, other: t.other + x.other }),
            { km: 0, r: 0, fuel: 0, repair: 0, other: 0 },
          );
          const generalSum = expenseTotal(general);

          return (
            <section key={dir.id}>
              <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold">
                <span className="size-3 rounded-full" style={{ background: dir.color }} />
                {dir.name}
              </h2>

              <div className="mb-4 grid gap-3 sm:grid-cols-3">
                <div className="tile p-5">
                  <div className="text-sm text-zinc-500">Дохід</div>
                  <div className="text-3xl font-semibold tracking-tight tabular-nums">{formatMoney(revenue, cur)}</div>
                  <div className="mt-1 text-xs text-zinc-500">
                    {km.toLocaleString("uk-UA", { maximumFractionDigits: 0 })} км · з актів: {fromActs}{estimated > 0 && `, ще без акту: ${estimated} (оцінка км × ставка)`}
                  </div>
                </div>
                <div className="tile p-5">
                  <div className="text-sm text-zinc-500">Витрати</div>
                  <div className="text-3xl font-semibold tracking-tight tabular-nums">{formatMoney(spent, cur)}</div>
                  <div className="mt-1 text-xs text-zinc-500">пальне {formatMoney(totals.fuel, cur)} · ремонти {formatMoney(totals.repair, cur)}</div>
                </div>
                <div className={`tile p-5 ${revenue - spent < 0 ? "ring-2 ring-rose-200" : ""}`}>
                  <div className="text-sm text-zinc-500">Прибуток</div>
                  <div className={`text-3xl font-semibold tracking-tight tabular-nums ${revenue - spent < 0 ? "text-rose-600" : "text-emerald-600"}`}>{formatMoney(revenue - spent, cur)}</div>
                  <div className="mt-1 text-xs text-zinc-500">{km ? `${((revenue - spent) / km).toFixed(2)} ${cur} на закритий км` : "—"}</div>
                </div>
              </div>

              <Card title="По кожній фурі" className="mb-4 overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="text-left text-xs text-zinc-500">
                    <tr className="border-b border-zinc-100">
                      <th className="py-2 font-medium">Фура</th>
                      <th className="py-2 text-right font-medium">Закрито км</th>
                      <th className="py-2 text-right font-medium">Дохід</th>
                      <th className="py-2 text-right font-medium">Пальне</th>
                      <th className="py-2 text-right font-medium">Ремонт, запчастини</th>
                      <th className="py-2 text-right font-medium">Інше</th>
                      <th className="py-2 text-right font-medium">Прибуток</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {rows.map((x) => (
                      <tr key={x.v.id} className="hover:bg-zinc-50">
                        <td className="py-2.5"><Plate vehicle={x.v} href={`/fleet/${x.v.id}?tab=money`} /></td>
                        <td className="py-2.5 text-right tabular-nums">{x.km.toLocaleString("uk-UA")}</td>
                        <td className="py-2.5 text-right tabular-nums">{formatMoney(x.r, cur)}</td>
                        <td className="py-2.5 text-right tabular-nums text-zinc-600">{formatMoney(x.fuel, cur)}</td>
                        <td className="py-2.5 text-right tabular-nums text-zinc-600">{formatMoney(x.repair, cur)}</td>
                        <td className="py-2.5 text-right tabular-nums text-zinc-600">{formatMoney(x.other, cur)}</td>
                        <td className={`py-2.5 text-right font-semibold tabular-nums ${x.profit < 0 ? "text-rose-600" : ""}`}>{formatMoney(x.profit, cur)}</td>
                      </tr>
                    ))}
                    {generalSum > 0 && (
                      <tr className="text-zinc-600">
                        <td className="py-2.5">Загальні витрати (не на одну фуру)</td>
                        <td /><td />
                        <td colSpan={3} className="py-2.5 text-right tabular-nums">{formatMoney(generalSum, cur)}</td>
                        <td className="py-2.5 text-right tabular-nums">−{formatMoney(generalSum, cur)}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-zinc-200 font-semibold">
                      <td className="py-2.5">Разом</td>
                      <td className="py-2.5 text-right tabular-nums">{totals.km.toLocaleString("uk-UA")}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(totals.r, cur)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(totals.fuel, cur)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(totals.repair, cur)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(totals.other + generalSum, cur)}</td>
                      <td className="py-2.5 text-right tabular-nums">{formatMoney(revenue - spent, cur)}</td>
                    </tr>
                  </tfoot>
                </table>
                <p className="mt-3 text-xs text-zinc-500">
                  Дохід — з актів замовника (сума з акту). Поки акту за тиждень немає, показуємо оцінку: км × ставка. GPS для грошей не використовується.
                </p>
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Ставка за км" action={<History entries={d.changeLog.filter((e) => e.entity === "rate" && e.entity_id === dir.id)} />}>
                  <div className="mb-3 space-y-1 text-sm">
                    <div className="flex justify-between"><span className="text-zinc-500">Для всіх машин</span><b>{generalRate ? `${generalRate.rate_per_km} ${cur}/км з ${formatDate(generalRate.valid_from)}` : "не задано"}</b></div>
                    {ownRates.map(({ v, r }) => (
                      <div key={v.id} className="flex justify-between"><span className="text-zinc-500">{vehicleName(v)}</span><b>{r!.rate_per_km} {cur}/км з {formatDate(r!.valid_from)}</b></div>
                    ))}
                  </div>
                  <RateForm direction={dir} vehicles={d.vehicles.filter((v) => v.direction_id === dir.id)} />
                  <p className="mt-2 text-xs text-zinc-500">Нова ставка діє з вибраної дати. Минулі тижні рахуються за старою, тому звіти не зміняться.</p>
                </Card>

                <Card title="Усі витрати за місяць">
                  {expenses.length === 0 ? <Empty>Витрат за цей місяць немає</Empty> : (
                    <ul className="max-h-96 divide-y divide-zinc-100 overflow-y-auto text-sm">
                      {[...expenses].sort((a, b) => (a.spent_on < b.spent_on ? 1 : -1)).map((e) => (
                        <li key={e.id} className="flex justify-between gap-3 py-2">
                          <span className="min-w-0">
                            <span className="text-xs text-zinc-500">{formatDate(e.spent_on)} · </span>
                            {e.vehicle_id ? vehicleName(d.vehicleById.get(e.vehicle_id)) : "загальні"} · {EXPENSE_CATEGORY[e.category]}
                            {e.description && <span className="text-zinc-500"> · {e.description}</span>}
                            {e.deduct_from_driver && <Badge tone="ml-1 bg-amber-100 text-amber-800">з водія</Badge>}
                          </span>
                          <span className="shrink-0 tabular-nums">{formatMoney(e.amount, e.currency)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
