import { PendingButton } from "@/components/pending-button";
import { Banknote, CircleCheck, CreditCard, ImageIcon, Receipt, User } from "lucide-react";
import { FileInput } from "@/components/file-input";
import Link from "next/link";
import { addLedgerEntry, decideKmReport, decideLedger, setCompensated } from "@/lib/actions";
import { formatDate, vehicleName } from "@/lib/domain";
import { EXPENSE_CHOICES } from "@/lib/labels";
import { awaitingCompensation, counts, LEDGER_KIND, type PayslipDraft } from "@/lib/payroll";
import type { Driver, KmReport, LedgerEntry, LedgerKind, Vehicle } from "@/lib/types";
import { Badge } from "./ui";
import { Swipe } from "./swipe";

export const uah = (n: number) =>
  `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("uk-UA", { minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 })} ₴`;

const SOURCE: Record<LedgerEntry["source"], string> = { admin: "адмін", driver: "водій у кабінеті", telegram: "водій у Telegram", auto: "програма" };

/** Запис водія, що чекає на рішення: чотири кнопки, як у Telegram. */
export function DecideCard({ e, driver, vehicles, back }: { e: LedgerEntry; driver?: Driver; vehicles: Vehicle[]; back: string }) {
  // Свайп вправо не вмикаємо: тут три різні «погодити», хай обирає кнопкою.
  return (
    <Swipe right={null}>
    <form action={decideLedger} className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3 text-sm">
      <input type="hidden" name="id" value={e.id} />
      <input type="hidden" name="back" value={back} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold">
            {driver ? <Link href={`/drivers/${driver.id}?tab=pay`} className="hover:underline">{driver.full_name}</Link> : "Водій"} заплатив{" "}
            <span className="tabular-nums">{uah(Number(e.amount))}</span>
          </div>
          <div className="text-xs text-zinc-600">
            {formatDate(e.on_date)} · {e.description ?? "без опису"} · {SOURCE[e.source]}
            {e.payer === "driver" && <b> · водій пише: за мій рахунок</b>}
          </div>
        </div>
        {e.receipt_path ? (
          <a href={`/files/${e.receipt_path}`} target="_blank" className="chip"><Receipt className="size-3" /> чек</a>
        ) : (
          <Badge tone="bg-zinc-200 text-zinc-700">{e.no_receipt === "later" ? "чек дошле пізніше" : "без чека"}</Badge>
        )}
        {e.no_receipt === "not_given" && <Badge tone="bg-amber-100 text-amber-800">чека не дали, фото покупки</Badge>}
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <input name="amount" defaultValue={e.amount} inputMode="decimal" className="field py-1.5" aria-label="Сума" />
        <select name="vehicle_id" defaultValue={e.vehicle_id ?? ""} className="field py-1.5" aria-label="Машина">
          <option value="">— без машини —</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
        </select>
        <select name="category" defaultValue="other" className="field py-1.5" aria-label="Категорія витрати">
          {EXPENSE_CHOICES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <button name="decision" value="company_paid" className="btn py-1.5 text-xs"><CircleCheck className="size-4" /> Фірма · компенсовано</button>
        <button name="decision" value="company" className="btn py-1.5 text-xs"><CircleCheck className="size-4" /> Фірма · до зарплати</button>
        <button name="decision" value="driver" className="btn-ghost col-span-2 py-1.5 text-xs sm:col-span-1"><User className="size-4" /> За рахунок водія</button>
      </div>
      <div className="mt-2 flex gap-2">
        <input name="reason" placeholder="причина, якщо відхилити" className="field min-w-0 flex-1 py-1.5 text-xs" />
        <button name="decision" value="reject" className="btn-ghost shrink-0 py-1.5 text-xs text-rose-700">✕ Відхилити</button>
      </div>
      <p className="mt-1.5 text-[11px] text-zinc-500">Обидві кнопки «Фірма» записують витрату на фуру. «Компенсовано» = гроші водію вже віддали, до виплати не додається. «До зарплати» = + водію до виплати. «За рахунок водія» = лишається в історії, грошей не рухає.</p>
    </form>
    </Swipe>
  );
}

/** Історія рахунку водія: кожен запис, хто вніс, хто затвердив. */
export function LedgerList({ entries, vehicles, adminBack }: { entries: LedgerEntry[]; vehicles: Map<string, Vehicle>; /** Адмін бачить кнопку «Компенсовано». */ adminBack?: string }) {
  if (!entries.length) return <p className="py-6 text-center text-sm text-zinc-400">Записів ще немає</p>;
  return (
    <ul className="divide-y divide-zinc-100 text-sm">
      {entries.map((e) => (
        <li key={e.id} className={`flex justify-between gap-3 py-2 ${counts(e) ? "" : "opacity-60"}`}>
          <span className="min-w-0">
            <span className="text-xs text-zinc-500">{formatDate(e.on_date)} · </span>
            <b className="font-medium">{LEDGER_KIND[e.kind].label}</b>
            {e.description && <span className="text-zinc-600"> · {e.description}</span>}
            {e.vehicle_id && <span className="text-xs text-zinc-500"> · {vehicleName(vehicles.get(e.vehicle_id))}</span>}
            <span className="ml-1 inline-flex gap-1 align-middle">
              {e.status === "pending" && <Badge tone="bg-amber-100 text-amber-800">чекає</Badge>}
              {e.status === "rejected" && <Badge tone="bg-zinc-200 text-zinc-600">відхилено{e.reject_reason ? `: ${e.reject_reason}` : ""}</Badge>}
              {e.kind === "reimburse" && e.payer === "driver" && e.status === "approved" && <Badge tone="bg-zinc-200 text-zinc-600">за рахунок водія</Badge>}
              {e.compensated_at && <Badge tone="bg-emerald-100 text-emerald-800">компенсовано {formatDate(e.compensated_at.slice(0, 10))}</Badge>}
              {awaitingCompensation(e) && <Badge tone="bg-sky-100 text-sky-800">до зарплати</Badge>}
              {e.no_receipt === "later" && !e.receipt_path && <Badge tone="bg-amber-100 text-amber-800">чек пізніше</Badge>}
              {e.no_receipt === "not_given" && <Badge tone="bg-zinc-200 text-zinc-600">чека не дали</Badge>}
              {e.receipt_path && <a href={`/files/${e.receipt_path}`} target="_blank" className="text-xs text-sky-700 underline">{e.no_receipt === "not_given" ? "фото" : "чек"}</a>}
            </span>
            {adminBack && e.kind === "reimburse" && e.status === "approved" && e.payer === "company" && (
              <form action={setCompensated} className="mt-1">
                <input type="hidden" name="id" value={e.id} />
                <input type="hidden" name="back" value={adminBack} />
                {e.compensated_at ? (
                  <button name="value" value="off" className="text-[11px] text-zinc-500 underline">↺ ні, не компенсовано (додати до зарплати)</button>
                ) : (
                  <button name="value" value="on" className="chip px-2 py-0.5 text-[11px]"><Banknote className="size-3" /> Позначити: компенсовано</button>
                )}
              </form>
            )}
            <span className="block text-[11px] text-zinc-400">
              вніс: {SOURCE[e.source]}{e.created_by ? ` (${e.created_by})` : ""}
              {e.decided_by && e.source !== "admin" ? ` · вирішив ${e.decided_by}` : ""}
            </span>
          </span>
          <span className={`shrink-0 font-medium tabular-nums ${e.amount < 0 ? "text-rose-700" : "text-emerald-700"}`}>{e.amount > 0 ? "+" : ""}{uah(Number(e.amount))}</span>
        </li>
      ))}
    </ul>
  );
}

const ADMIN_KINDS: LedgerKind[] = ["bonus", "advance", "deduction", "reimburse", "correction"];

export function AddLedgerForm({ driver, vehicles, back }: { driver: Driver; vehicles: Vehicle[]; back: string }) {
  return (
    <form action={addLedgerEntry} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="driver_id" value={driver.id} />
      <input type="hidden" name="back" value={back} />
      <div>
        <label className="label">Що це</label>
        <select name="kind" className="field">
          {ADMIN_KINDS.map((k) => <option key={k} value={k}>{LEDGER_KIND[k].sign > 0 ? "＋ " : LEDGER_KIND[k].sign < 0 ? "− " : "± "}{LEDGER_KIND[k].label}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Сума, ₴</label>
        <input name="amount" inputMode="decimal" required className="field" placeholder="напр. 600" />
      </div>
      <div>
        <label className="label">Машина</label>
        <select name="vehicle_id" className="field" defaultValue={vehicles.find((v) => v.current_driver_id === driver.id || v.second_driver_id === driver.id)?.id ?? ""}>
          <option value="">— без машини —</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Дата</label>
        <input name="on_date" type="date" className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Опис</label>
        <input name="description" className="field" placeholder="напр. мийка фури, аванс на дорогу, штраф" />
      </div>
      <div>
        <label className="label">Чек (необов&apos;язково)</label>
        <FileInput name="receipt" label="Фото чека" accept="image/*,application/pdf" />
      </div>
      <div>
        <label className="label">Категорія витрати фури</label>
        <select name="category" defaultValue="other" className="field">
          {EXPENSE_CHOICES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="also_expense" className="size-4" /> Це ще й витрата фури (мийка, ремонт, запчастина, яку оплатив водій)
      </label>
      <div className="sm:col-span-2"><PendingButton className="btn">Записати</PendingButton></div>
    </form>
  );
}

/** Розрахунковий лист. */
export function PayslipTable({ p }: { p: Pick<PayslipDraft, "opening" | "lines" | "plus" | "minus" | "closing"> }) {
  return (
    <table className="w-full text-sm">
      <tbody className="divide-y divide-zinc-100">
        <tr><td className="py-1.5 text-zinc-500" colSpan={2}>Залишок з минулих місяців</td><td className="py-1.5 text-right tabular-nums">{uah(p.opening)}</td></tr>
        {p.lines.map((l, i) => (
          <tr key={i}>
            <td className="py-1.5 pr-2 text-xs whitespace-nowrap text-zinc-500">{formatDate(l.date)}</td>
            <td className="py-1.5">{LEDGER_KIND[l.kind].label}<span className="text-zinc-500"> · {l.description}</span></td>
            <td className={`py-1.5 text-right tabular-nums ${l.amount < 0 ? "text-rose-700" : ""}`}>{l.amount > 0 ? "+" : ""}{uah(l.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className="border-t-2 border-zinc-200">
        <tr><td colSpan={2} className="pt-2 text-zinc-500">Плюси / мінуси за місяць</td><td className="pt-2 text-right text-xs tabular-nums">+{uah(p.plus)} / {uah(p.minus)}</td></tr>
        <tr className="text-base font-semibold"><td colSpan={2} className="py-1">{p.closing >= 0 ? "До виплати водію" : "Водій винен фірмі"}</td><td className="py-1 text-right tabular-nums">{uah(Math.abs(p.closing))}</td></tr>
      </tfoot>
    </table>
  );
}

/** Як вийшла сума за км: «11 240 км × 6,5 ₴ = 73 060 ₴ − пошта 18 400 ₴ = 54 660 ₴». */
export function PayFormula({ p }: { p: Partial<PayslipDraft> & Pick<PayslipDraft, "km" | "km_rate" | "km_pay"> }) {
  if (!p.km_rate) return null;
  const minus = [p.deduction ? `− ${uah(p.deduction)} фіксовано` : null, p.np_paid ? `− ${uah(p.np_paid)} виплатила пошта` : null].filter(Boolean);
  return (
    <p className="mb-3 rounded-xl bg-zinc-50 px-3 py-2 text-sm tabular-nums">
      {p.template_name && <span className="mb-0.5 block text-xs text-zinc-500">Шаблон: {p.template_name}</span>}
      {p.km.toLocaleString("uk-UA")} км × {p.km_rate} ₴ = {uah(p.km_pay)}
      {minus.length > 0 && <> {minus.join(" ")} = <b>{uah(p.net_pay ?? p.km_pay)}</b></>}
    </p>
  );
}

/** Км водія зі скріну: затвердити (можна виправити число) або відхилити. */
export function KmReportCard({ r, driver, back }: { r: KmReport; driver?: Driver; back: string }) {
  return (
    <Swipe>
    <form action={decideKmReport} className="rounded-2xl border border-sky-200 bg-sky-50/50 p-3 text-sm">
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="back" value={back} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-semibold">
            {driver ? <Link href={`/drivers/${driver.id}?tab=pay`} className="hover:underline">{driver.full_name}</Link> : "Водій"}: км {r.period_from && r.period_to ? `за ${formatDate(r.period_from)} – ${formatDate(r.period_to)}` : `за ${r.month}`}
          </div>
          {r.pay_method && (
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-700">
              {r.pay_method === "card" ? <><CreditCard className="size-3.5" /> На карту {r.card_number ? `•••• ${r.card_number.slice(-4)}` : ""}{r.card_holder ? ` · ${r.card_holder}` : ""}</> : <><Banknote className="size-3.5" /> Готівкою</>}
            </div>
          )}
          {r.note && <div className="text-xs text-zinc-600">{r.note}</div>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {r.screenshot_path ? <a href={`/files/${r.screenshot_path}`} target="_blank" className="chip"><ImageIcon className="size-3" /> скрін км</a> : <Badge tone="bg-zinc-200 text-zinc-700">без скріну</Badge>}
          {r.np_screenshot_path && <a href={`/files/${r.np_screenshot_path}`} target="_blank" className="chip"><ImageIcon className="size-3" /> скрін пошти</a>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input name="km" defaultValue={r.km} inputMode="numeric" className="field w-32 py-1.5" aria-label="Км" />
        <span className="text-xs text-zinc-500">км</span>
        {r.np_paid != null && (
          <>
            <input name="np_paid" defaultValue={r.np_paid} inputMode="decimal" className="field w-32 py-1.5" aria-label="Пошта виплатила, ₴" />
            <span className="text-xs text-zinc-500">₴ виплатила пошта</span>
          </>
        )}
        <button name="decision" value="approve" className="btn py-1.5 text-xs"><CircleCheck className="size-4" /> Затвердити</button>
        <button name="decision" value="reject" className="btn-ghost py-1.5 text-xs text-rose-700">✕ Відхилити</button>
      </div>
      <p className="mt-1.5 text-[11px] text-zinc-500">Затверджені км зі скріну замінюють км з таблиць НЕО-ТРАНС у розрахунку цього водія за місяць.</p>
    </form>
    </Swipe>
  );
}
