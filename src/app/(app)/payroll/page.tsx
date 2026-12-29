import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { DecideCard, KmReportCard, uah } from "@/components/ledger";
import { PayTemplates } from "@/components/pay-templates";
import { HandoverRequestCard, TireRequestCard, TruckRequestCard, VacationCard } from "@/components/requests";
import { Card, Empty, PageHeader } from "@/components/ui";
import { closeMonth, reopenMonth } from "@/lib/actions";
import { debtsBySupplier, findDuplicates, noDocumentSummary } from "@/lib/alerts";
import { loadAll } from "@/lib/data";
import { formatDate, inMonth, vehicleName } from "@/lib/domain";
import { draftPayslip } from "@/lib/payroll";

const monthName = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });
function shiftMonth(m: string, delta: number) {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return d.toISOString().slice(0, 7);
}

/** Зарплата водіїв: погодження, розрахунок по кожному і закриття місяця. */
export default async function PayrollPage({ searchParams }: PageProps<"/payroll">) {
  const sp = await searchParams;
  const d = await loadAll();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : d.today.slice(0, 7);
  const closed = d.monthCloses.find((m) => m.month === month);
  const pending = d.ledger.filter((e) => e.status === "pending");
  const pendingKm = d.kmReports.filter((r) => r.status === "pending");
  const vacations = d.events.filter((e) => e.status === "pending");
  const handoverReqs = d.handovers.filter((h) => h.status === "pending");
  const tireReqs = d.tireRequests.filter((r) => r.status === "pending");
  const truckReqs = d.allDrivers.filter((x) => x.requested_vehicle_id && d.vehicleById.has(x.requested_vehicle_id));
  const waiting = truckReqs.length + pending.length + pendingKm.length + vacations.length + handoverReqs.length + tireReqs.length;
  const back = `/payroll?month=${month}`;
  const data = d.payData;

  const payOrgs = d.me.role === "admin" ? d.me.pay : [d.me.org];
  const rows = d.allDrivers
    .filter((x) => payOrgs.includes(x.org_id ?? "main"))
    .filter((x) => x.status !== "inactive" || d.ledger.some((e) => e.driver_id === x.id))
    .map((x) => {
      const slip = d.payslips.find((p) => p.driver_id === x.id && p.month === month);
      const draft = draftPayslip(x, month, data);
      const truck = d.vehicles.find((v) => v.current_driver_id === x.id || v.second_driver_id === x.id);
      return { x, truck, p: slip ?? draft, draft, pendingN: draft.pending, final: Boolean(slip) };
    });
  const total = rows.reduce((s, r) => s + Math.max(0, r.p.closing), 0);

  // Перевірки перед закриттям місяця.
  const checks = [
    { ok: waiting === 0, text: `Погодження водіїв: ${waiting ? `${waiting} чекають` : "усе вирішено"}`, href: "#approvals" },
    { ok: !d.acts.some((a) => a.status === "review"), text: `Акти замовника: ${d.acts.filter((a) => a.status === "review").length || "усі"} ${d.acts.some((a) => a.status === "review") ? "треба перевірити" : "перевірені"}`, href: "/expenses#acts" },
    { ok: !d.inbox.some((m) => m.status === "review"), text: `Вхідні: ${d.inbox.filter((m) => m.status === "review").length || "усі"} ${d.inbox.some((m) => m.status === "review") ? "листів не рознесено" : "рознесені"}`, href: "/inbox" },
    { ok: findDuplicates(d.expenses.filter((e) => inMonth(e.spent_on, month))).length === 0, text: "Дублі чеків перевірені", href: "/alerts#dup" },
    { ok: true, info: true, text: `Витрачено без чека за місяць: ${uah(noDocumentSummary(d.expenses, month).total)}`, href: `/expenses?month=${month}` },
    { ok: true, info: true, text: `Борги постачальникам: ${uah(debtsBySupplier(d.expenses).reduce((s, g) => s + (g.currency === "UAH" ? g.total : 0), 0))}`, href: "/expenses#debts" },
  ];

  return (
    <>
      <PageHeader
        title="Зарплата водіїв"
        subtitle={
          <span className="flex items-center gap-3">
            <Link href={`/payroll?month=${shiftMonth(month, -1)}`} className="btn-ghost px-2 py-0.5">←</Link>
            <span className="font-medium capitalize text-zinc-800">{monthName(month)}</span>
            <Link href={`/payroll?month=${shiftMonth(month, 1)}`} className="btn-ghost px-2 py-0.5">→</Link>
            {closed && <span className="chip bg-emerald-100 text-emerald-800">закрито {formatDate(closed.closed_at.slice(0, 10))}</span>}
          </span>
        }
      />

      <section id="approvals" className="mb-6 scroll-mt-24">
        <h2 className="mb-2 text-base font-semibold">Чекають на погодження: {waiting}</h2>
        {waiting === 0 ? <Empty>Усе вирішено</Empty> : (
          <div className="grid gap-3 lg:grid-cols-2">
            {truckReqs.map((x) => <TruckRequestCard key={x.id} x={x} d={d} back={`${back}#approvals`} />)}
            {pending.map((e) => <DecideCard key={e.id} e={e} driver={d.driverById.get(e.driver_id)} vehicles={d.allVehicles} back={`${back}#approvals`} />)}
            {pendingKm.map((r) => <KmReportCard key={r.id} r={r} driver={d.driverById.get(r.driver_id)} back={`${back}#approvals`} />)}
            {handoverReqs.map((h) => <HandoverRequestCard key={h.id} h={h} d={d} back={`${back}#approvals`} />)}
            {vacations.map((e) => <VacationCard key={e.id} e={e} d={d} back={`${back}#approvals`} />)}
            {tireReqs.map((r) => <TireRequestCard key={r.id} r={r} d={d} back={`${back}#approvals`} />)}
          </div>
        )}
      </section>

      <Card title={`Розрахунок за ${monthName(month)}`} className="mb-6 overflow-x-auto">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr className="border-b border-zinc-100">
              <th className="py-2 font-medium">Водій</th>
              <th className="py-2 font-medium">Фура</th>
              <th className="py-2 font-medium">Шаблон</th>
              <th className="py-2 text-right font-medium">Км</th>
              <th className="py-2 text-right font-medium">Ставка</th>
              <th className="py-2 text-right font-medium">Залишок</th>
              <th className="py-2 text-right font-medium">Плюси</th>
              <th className="py-2 text-right font-medium">Мінуси</th>
              <th className="py-2 text-right font-medium">До виплати</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map(({ x, truck, p, draft, pendingN, final }) => (
              <tr key={x.id} className="hover:bg-zinc-50">
                <td className="py-2"><Link href={`/drivers/${x.id}?tab=pay&month=${month}`} className="font-medium hover:underline">{x.full_name}</Link>{pendingN > 0 && <span className="ml-1 text-xs text-amber-700">· {pendingN} чекає</span>}</td>
                <td className="py-2 text-zinc-600">{truck ? <><Link href={`/fleet/${truck.id}`} className="hover:underline">{vehicleName(truck)}</Link>{truck.trailer_id && d.vehicleById.has(truck.trailer_id) && <Link href={`/fleet/${truck.trailer_id}`} className="block text-xs text-zinc-500 hover:underline">+ {vehicleName(d.vehicleById.get(truck.trailer_id))}</Link>}</> : "—"}</td>
                <td className="max-w-40 truncate py-2 text-xs text-zinc-600" title={draft.template_name ?? ""}>{draft.template_name ?? "—"}{draft.np_paid > 0 && <span className="block text-[10px] text-zinc-500">пошта −{uah(draft.np_paid)}</span>}{draft.deduction > 0 && <span className="block text-[10px] text-zinc-500">−{uah(draft.deduction)} фікс.</span>}</td>
                <td className="py-2 text-right tabular-nums">{p.km.toLocaleString("uk-UA")}{"km_source" in p && p.km_source === "screens" && <span className="ml-1 text-[10px] text-sky-700">скрін</span>}</td>
                <td className="py-2 text-right tabular-nums">{p.km_rate ?? <span className="text-amber-700">не задано</span>}</td>
                <td className={`py-2 text-right tabular-nums ${p.opening < 0 ? "text-rose-700" : ""}`}>{uah(p.opening)}</td>
                <td className="py-2 text-right tabular-nums text-emerald-700">+{uah(p.plus)}</td>
                <td className="py-2 text-right tabular-nums text-rose-700">{uah(p.minus)}</td>
                <td className={`py-2 text-right font-semibold tabular-nums ${p.closing < 0 ? "text-rose-700" : ""}`}>{uah(p.closing)}{!final && <span className="block text-[10px] font-normal text-zinc-400">попередньо</span>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-zinc-200 font-semibold">
              <td className="py-2" colSpan={8}>Разом до виплати</td>
              <td className="py-2 text-right tabular-nums">{uah(total)}</td>
            </tr>
          </tfoot>
        </table>
        <p className="mt-3 text-xs text-zinc-500">
          Км беруться зі скрінів водія (якщо затверджені) або з актів НЕО-ТРАНС: кожен рейс іде водію, який був на фурі в цей день (за передачами фури). Якщо екіпаж з двох, км діляться навпіл.
          Поки місяць відкритий, цифри попередні.
        </p>
      </Card>

      <PayTemplates d={d} back={back} />

      <section id="close" className="tile scroll-mt-24 p-4 sm:p-5">
        <h2 className="text-base font-semibold">Закриття місяця</h2>
        <p className="mb-3 text-xs text-zinc-500">
          Після закриття цифри місяця і розрахункові листи фіксуються. Нові витрати з датою цього місяця не приймаються, виправлення йдуть записом у наступному.
          Так не буде суперечок, «скільки було».
        </p>
        <ul className="mb-4 space-y-1.5 text-sm">
          {checks.map((c) => (
            <li key={c.text}>
              <Link href={c.href} className="flex items-center gap-2 hover:underline">
                <span className={c.info ? "text-zinc-400" : c.ok ? "text-emerald-600" : "text-amber-600"}>{c.info ? "•" : c.ok ? "✓" : "!"}</span>
                {c.text}
              </Link>
            </li>
          ))}
        </ul>
        {closed ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-sm">
              Закрито {formatDate(closed.closed_at.slice(0, 10))}{closed.closed_by ? `, ${closed.closed_by}` : ""}. Дохід {uah(closed.summary.revenue)}, витрати {uah(closed.summary.expenses)}, з них без документів {uah(closed.summary.no_document)}, нараховано водіям за км {uah(closed.summary.payroll)}.
            </div>
            <form action={reopenMonth}>
              <input type="hidden" name="month" value={month} />
              <PendingButton className="btn-ghost text-xs">Відкрити знову</PendingButton>
            </form>
          </div>
        ) : (
          <form action={closeMonth} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="month" value={month} />
            {pending.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-amber-800">
                <input type="checkbox" name="force" value="yes" className="size-4" /> Закрити, хоч {pending.length} записів ще чекають
              </label>
            )}
            <PendingButton className="btn">Закрити {monthName(month)}</PendingButton>
          </form>
        )}
      </section>
    </>
  );
}
