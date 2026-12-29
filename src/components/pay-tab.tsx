import { wallets } from "@/lib/labels";
import { Eye } from "lucide-react";
import Link from "next/link";
import { AddLedgerForm, DecideCard, KmReportCard, LedgerList, PayFormula, PayslipTable, uah } from "@/components/ledger";
import { History } from "@/components/history";
import { Card } from "@/components/ui";
import { addLedgerEntry, previewAsDriver, updateDriverPay } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { formatDate, vehicleName } from "@/lib/domain";
import { balance, draftPayslip, driverKm, payTerms } from "@/lib/payroll";

/** Вкладка «Рахунок і зарплата» на сторінці водія. */
export async function PayTab({ driverId, month }: { driverId: string; month: string }) {
  const d = await loadAll();
  const x = d.driverById.get(driverId)!;
  const back = `/drivers/${x.id}?tab=pay&month=${month}`;
  const data = { ledger: d.ledger, acts: d.acts, actLines: d.actLines, allVehicles: d.allVehicles, handovers: d.handovers, kmReports: d.kmReports, payTemplates: d.payTemplates };
  const slip = d.payslips.find((p) => p.driver_id === x.id && p.month === month);
  const draft = draftPayslip(x, month, data);
  const p = slip ?? draft;
  const terms = payTerms(x, d.payTemplates);
  const bal = balance(d.ledger, x.id);
  const mine = d.ledger.filter((e) => e.driver_id === x.id);
  const pending = mine.filter((e) => e.status === "pending");
  const kmPending = d.kmReports.filter((r) => r.driver_id === x.id && r.status === "pending");
  const slips = d.payslips.filter((s) => s.driver_id === x.id).sort((a, b) => (a.month < b.month ? 1 : -1));
  const { trips } = driverKm(x.id, month, data);
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="space-y-4">
        <section className="tile p-5">
          <div className="text-sm text-zinc-500">{bal >= 0 ? "Фірма винна водію зараз" : "Водій винен фірмі зараз"}</div>
          <div className={`text-4xl font-semibold tracking-tight tabular-nums ${bal < 0 ? "text-rose-600" : ""}`}>{uah(Math.abs(bal))}</div>
          <div className="mt-1 text-xs text-zinc-500">усі затверджені записи; нарахування за км додається при закритті місяця</div>
        </section>

        <Card
          title={`Розрахунковий лист: ${monthLabel}`}
          action={<a href={`/print/payslip/${x.id}?month=${month}`} target="_blank" className="text-xs text-zinc-500 underline">друк / PDF</a>}
        >
          {!slip && <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Попередній розрахунок: місяць ще не закрито, км можуть додатися з нових актів.</p>}
          <div className="mb-3 grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-zinc-50 p-2"><div className="font-semibold tabular-nums">{p.km.toLocaleString("uk-UA")}</div><div className="text-xs text-zinc-500">{"km_source" in p && p.km_source === "screens" ? "км зі скрінів" : "км з таблиць НЕО-ТРАНС"}</div></div>
            <div className="rounded-xl bg-zinc-50 p-2"><div className="font-semibold tabular-nums">{p.km_rate ?? "—"}</div><div className="text-xs text-zinc-500">₴ за км</div></div>
            <div className="rounded-xl bg-zinc-50 p-2"><div className="font-semibold tabular-nums">{uah(p.km_pay)}</div><div className="text-xs text-zinc-500">за км</div></div>
          </div>
          {!slip && <PayFormula p={draft} />}
          <PayslipTable p={p} />
          {trips.length > 0 && (
            <details className="mt-3 text-xs text-zinc-600">
              <summary className="cursor-pointer">Рейси з актів: {trips.length}</summary>
              <ul className="mt-1 space-y-0.5">{trips.map((t, i) => <li key={i}>{formatDate(t.date)} · {t.route} · {t.km} км · {vehicleName(d.vehicleById.get(t.vehicle_id))}</li>)}</ul>
            </details>
          )}
        </Card>

        <Card title={`Усі записи: ${mine.length}`}>
          <LedgerList entries={mine} vehicles={d.vehicleById} adminBack={back} />
        </Card>
      </div>

      <div className="space-y-4">
        {pending.length + kmPending.length > 0 && (
          <Card title={`Чекають рішення: ${pending.length + kmPending.length}`}>
            <div className="space-y-2">
              {pending.map((e) => <DecideCard key={e.id} e={e} driver={x} vehicles={d.allVehicles} back={back} />)}
              {kmPending.map((r) => <KmReportCard key={r.id} r={r} driver={x} back={back} />)}
            </div>
          </Card>
        )}
        <Card title="Внести в рахунок">
          <AddLedgerForm driver={x} vehicles={d.allVehicles} back={back} />
        </Card>
        <Card title="Виплатити">
          <form action={addLedgerEntry} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="driver_id" value={x.id} />
            <input type="hidden" name="kind" value="payout" />
            <input type="hidden" name="back" value={back} />
            <div><label className="label">Сума, ₴</label><input name="amount" inputMode="decimal" defaultValue={p.closing > 0 ? p.closing : ""} required className="field w-36" /></div>
            <div><label className="label">Звідки</label><input name="wallet" list="wallets-pay" className="field w-40" placeholder="Рахунок фірми" /></div>
            <datalist id="wallets-pay">{wallets(d.me.org).map((w) => <option key={w} value={w} />)}</datalist>
            <button className="btn">Виплачено</button>
          </form>
        </Card>
        <Card title="Як рахувати зарплату" action={<History entries={d.changeLog.filter((e) => (e.entity === "driver" || e.entity === "ledger") && e.entity_id === x.id)} />}>
          <form action={updateDriverPay} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={x.id} />
            <input type="hidden" name="back" value={back} />
            <div className="sm:col-span-2">
              <label className="label">Шаблон</label>
              <select name="pay_template_id" defaultValue={x.pay_template_id ?? ""} className="field">
                <option value="">Без шаблону: лише своя ставка</option>
                {d.payTemplates.filter((t) => (t.org_id ?? "main") === (x.org_id ?? "main")).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}: {t.km_rate} ₴/км{t.monthly_deduction ? ` − ${t.monthly_deduction.toLocaleString("uk-UA")} ₴` : ""}{t.np_offset ? " − пошта" : ""}</option>
                ))}
              </select>
            </div>
            <div><label className="label">Своя ставка, ₴ за км <span className="font-normal text-zinc-400">· якщо інша</span></label><input name="km_rate" inputMode="decimal" defaultValue={x.km_rate ?? ""} className="field" placeholder={terms.template ? String(terms.template.km_rate) : "напр. 7"} /></div>
            <div><label className="label">Своє відрахування, ₴/міс <span className="font-normal text-zinc-400">· якщо інше</span></label><input name="pay_deduction" inputMode="decimal" defaultValue={x.pay_deduction ?? ""} className="field" placeholder={terms.template ? String(terms.template.monthly_deduction) : "0"} /></div>
            <div className="sm:col-span-2"><label className="label">Пошта для входу <span className="font-normal text-zinc-400">· пароль дає головний адмін: Профіль → Доступи</span></label><input name="email" type="email" defaultValue={x.email ?? ""} className="field" placeholder="vodiy@gmail.com" /></div>
            <div className="sm:col-span-2"><button className="btn">Зберегти</button></div>
          </form>
          {d.mode === "demo" && (
            <form action={previewAsDriver} className="mt-3">
              <input type="hidden" name="driver_id" value={x.id} />
              <button className="btn-ghost text-xs"><Eye className="size-4" /> Подивитися кабінет цього водія (демо)</button>
            </form>
          )}
          <p className="mt-2 text-xs text-zinc-500">
            Зараз: {terms.template ? terms.template.name : "без шаблону"}, {terms.rate ?? "—"} ₴/км{terms.deduction ? `, мінус ${terms.deduction.toLocaleString("uk-UA")} ₴ за місяць` : ""}{terms.npOffset ? ", мінус те, що виплатила пошта" : ""}{terms.custom ? " (своє для цього водія)" : ""}.
            Порожні поля беруться з шаблону, тож зміна шаблону дійде й сюди. Діє на місяці, які ще не закриті. <Link href="/payroll#templates" className="underline">Усі шаблони</Link>
          </p>
        </Card>
        {slips.length > 0 && (
          <Card title="Закриті місяці">
            <ul className="divide-y divide-zinc-100 text-sm">
              {slips.map((s) => (
                <li key={s.id} className="flex justify-between py-2">
                  <Link href={`/drivers/${x.id}?tab=pay&month=${s.month}`} className="hover:underline">{s.month}</Link>
                  <span className="tabular-nums">{uah(s.closing)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
