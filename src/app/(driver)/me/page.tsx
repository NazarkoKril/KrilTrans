import { PendingButton } from "@/components/pending-button";
import { RigCard } from "@/components/rig-card";
import { ArrowRightLeft, Banknote, CircleAlert, Clock, Palmtree, X, CreditCard, FileText, Gauge, LifeBuoy, Receipt, Route, Wallet } from "lucide-react";
import { FileInput } from "@/components/file-input";
import { ExpiryBadge } from "@/components/ui";
import { LedgerList, PayFormula, PayslipTable, uah } from "@/components/ledger";
import { TireLegend, TireScheme } from "@/components/tire-scheme";
import { ReplaceWheelsForm } from "@/components/replace-wheels";
import { ProblemForm, ProblemItem } from "@/components/problems";
import { WheelInfo } from "@/components/wheel-info";
import { CheckIn } from "./check-in";
import { driverAttachReceipt, driverHandover, driverKmReport, driverOdometer, driverReportPayment, driverVacationRequest, reportTire } from "@/lib/actions";
import { HANDOVER_CHECKS } from "@/lib/labels";
import { wheelPositions } from "@/lib/tires";
import { loadAll } from "@/lib/data";
import { daysBetween, formatDate, vehicleName } from "@/lib/domain";
import { balance, draftPayslip, payTerms } from "@/lib/payroll";
import { requireDriver } from "@/lib/session";

/** Кабінет водія: його фура, документи, рахунок і «Я заплатив». */
export default async function DriverHome({ searchParams }: PageProps<"/me">) {
  const me = await requireDriver();
  const sp = await searchParams;
  const d = await loadAll();
  const x = d.driverById.get(me.driverId)!;
  const truck = d.vehicles.find((v) => v.current_driver_id === x.id || v.second_driver_id === x.id);
  const trailer = truck?.trailer_id ? d.vehicleById.get(truck.trailer_id) : undefined;
  // Перший вхід (або «прийняти машину»): ПІБ і телефон → машина → огляд → пробіг.
  const step = typeof sp.step === "string" ? sp.step : !x.checked_in_at ? (x.requested_vehicle_id ? "wait" : "data") : null;
  if (step) return <CheckIn step={step} driver={x} truck={truck} trailer={trailer} d={d} ok={typeof sp.ok === "string" ? sp.ok : ""} />;
  const myTireReqs = d.tireRequests.filter((r) => r.status === "pending" && r.driver_id === x.id);
  const myProblems = d.problems.filter((p) => p.status === "open" && (p.driver_id === x.id || (truck && p.vehicle_id === truck.id)));
  const waitingReceipt = d.ledger.filter((e) => e.driver_id === x.id && e.no_receipt === "later" && !e.receipt_path && e.status !== "rejected");
  const myVacations = d.allEvents.filter((e) => e.kind === "vacation" && e.driver_id === x.id && e.ends_on && e.ends_on >= d.today).slice(0, 4);
  const myHandover = d.handovers.find((h) => h.status === "pending" && h.requested_by === x.id);
  const myKm = d.kmReports.filter((r) => r.driver_id === x.id).slice(0, 5);
  const month = d.today.slice(0, 7);
  const p = draftPayslip(x, month, d.payData);
  const bal = balance(d.ledger, x.id);
  const npOffset = payTerms(x, d.payTemplates).npOffset;
  const mine = d.ledger.filter((e) => e.driver_id === x.id).slice(0, 15);
  const docs = d.documents
    .filter((doc) => !doc.archived_at && doc.expires_on && doc.driver_id === x.id)
    .filter((doc) => daysBetween(d.today, doc.expires_on!) <= 30)
    .sort((a, b) => (a.expires_on! < b.expires_on! ? -1 : 1));
  const units = [truck, trailer].filter((v): v is NonNullable<typeof v> => Boolean(v));

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-zinc-500">Привіт,</p>
        <h1 className="text-2xl font-semibold tracking-tight">{x.full_name}</h1>
        {truck ? <p className="text-sm text-zinc-600">Фура {vehicleName(truck)}{trailer ? ` · причіп ${vehicleName(trailer)}` : ""}</p> : <p className="text-sm text-amber-700">За вами ще не закріплено фуру</p>}
        <a href="/me?step=truck" className="text-xs text-zinc-500 underline">Прийняти іншу машину</a>
      </div>

      {sp.sent && (
        <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">
          {{
            km: "✓ Пробіг збережено.",
            tire: "✓ Відмітку на колесі надіслано адміну.",
            problem: "✓ Проблему надіслано адмінам. Машина позначена червоним, поки її не вирішать.",
            receipt: "✓ Чек додано.",
            kmreport: "✓ Км надіслано. Чекає на затвердження адміна.",
            checkin: "✓ Машину прийнято. Гарної дороги!",
            vacation: "✓ Запит на відпустку надіслано. Відповідь побачите тут.",
            wheels: "✓ Заміну коліс надіслано адміну. Після погодження нові шини з'являться на схемі.",
            handover: "✓ Передачу надіслано адміну. Екіпаж зміниться, коли він підтвердить.",
          }[String(sp.sent)] ?? "✓ Надіслано. Чекає на затвердження адміна, відповідь побачите тут."}
        </p>
      )}

      <RigCard truck={truck} trailer={trailer} d={d} />

      {myProblems.length > 0 && (
        <section className="space-y-2">
          {myProblems.map((p) => <ProblemItem key={p.id} p={p} vehicles={d.vehicleById} drivers={d.driverById} back="/me" />)}
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <details className="tile p-4">
          <summary className="flex cursor-pointer list-none items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-violet-100 text-violet-700"><Palmtree className="size-5" /></span>
            <span><span className="block font-semibold">Попросити відпустку</span><span className="block text-xs text-zinc-500">{myVacations.find((e) => e.status === "pending") ? "є запит, чекає відповіді" : "з якого по яке число"}</span></span>
          </summary>
          <form action={driverVacationRequest} className="mt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div><label className="label">З</label><input name="from" type="date" required min={d.today} className="field" /></div>
              <div><label className="label">По</label><input name="to" type="date" required min={d.today} className="field" /></div>
            </div>
            <input name="reason" placeholder="Причина (необов'язково)" className="field" />
            <PendingButton className="btn w-full">Надіслати запит</PendingButton>
          </form>
          {myVacations.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs">
              {myVacations.map((e) => (
                <li key={e.id} className="flex justify-between gap-2">
                  <span>{formatDate(e.starts_on)} – {formatDate(e.ends_on)}</span>
                  <span className={e.status === "pending" ? "text-amber-600" : e.status === "rejected" ? "text-rose-600" : "text-emerald-600"}>{e.status === "pending" ? "чекає" : e.status === "rejected" ? "відмовлено" : "погоджено"}</span>
                </li>
              ))}
            </ul>
          )}
        </details>

        {truck && (
          <details className="tile p-4">
            <summary className="flex cursor-pointer list-none items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-amber-100 text-amber-700"><ArrowRightLeft className="size-5" /></span>
              <span><span className="block font-semibold">Передати машину</span><span className="block text-xs text-zinc-500">{myHandover ? "чекає підтвердження адміна" : "іншому водію: пробіг і огляд"}</span></span>
            </summary>
            {myHandover ? (
              <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Передачу {truck.plate} {formatDate(myHandover.handed_on)} надіслано. Чекає, поки адмін підтвердить.</p>
            ) : (
              <form action={driverHandover} className="mt-3 space-y-2">
                <div>
                  <label className="label">Кому</label>
                  <select name="to_driver_id" defaultValue="" className="field">
                    <option value="">Ще не знаю — адмін вирішить</option>
                    {d.drivers.filter((y) => y.id !== x.id && y.status !== "inactive").map((y) => <option key={y.id} value={y.id}>{y.full_name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="label">Коли</label><input name="date" type="date" defaultValue={d.today} className="field" /></div>
                  <div><label className="label">Пробіг, км</label><input name="odometer_km" inputMode="numeric" required placeholder={truck.odometer_km?.toLocaleString("uk-UA") ?? "км"} className="field tabular-nums" /></div>
                </div>
                <fieldset className="grid grid-cols-2 gap-1.5 text-sm">
                  <legend className="label">Огляд: зніміть галочку, де щось не так</legend>
                  {Object.entries(HANDOVER_CHECKS).map(([k, l]) => (
                    <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`check_${k}`} defaultChecked className="size-4 accent-emerald-600" /> {l}</label>
                  ))}
                </fieldset>
                <input name="notes" placeholder="Зауваження: подряпина, що зламано…" className="field" />
                <PendingButton className="btn w-full">Передати</PendingButton>
              </form>
            )}
          </details>
        )}
      </div>

      {truck && (
        <details className="tile p-4" open={sp.problem === "1"}>
          <summary className="cursor-pointer text-base font-semibold text-rose-700"><span className="inline-flex items-center gap-2"><CircleAlert className="size-5" /> Проблема з машиною</span></summary>
          <div className="mt-3"><ProblemForm hasTrailer={Boolean(trailer)} back="/me?sent=problem" /></div>
        </details>
      )}

      {waitingReceipt.length > 0 && (
        <section className="tile border-l-4 border-amber-400 p-4">
          <h2 className="mb-2 flex items-center gap-2 text-base font-semibold"><Receipt className="size-5 text-zinc-500" /> Дошліть чек</h2>
          <div className="space-y-2">
            {waitingReceipt.map((e) => (
              <form key={e.id} action={driverAttachReceipt} className="rounded-2xl bg-zinc-50 p-3 text-sm">
                <input type="hidden" name="id" value={e.id} />
                <div className="mb-2">{formatDate(e.on_date)} · {e.description} · <b>{uah(Number(e.amount))}</b></div>
                <div className="flex gap-2">
                  <FileInput name="receipt" label="Фото чека" accept="image/*,application/pdf" capture="environment" required />
                  <PendingButton className="btn">Додати</PendingButton>
                </div>
              </form>
            ))}
          </div>
        </section>
      )}

      <section className="tile p-4">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold"><Wallet className="size-5 text-zinc-500" /> Я заплатив</h2>
        <form action={driverReportPayment} className="space-y-3">
          <input name="amount" inputMode="decimal" required placeholder="Сума, ₴" className="field py-3 text-center text-2xl font-semibold" />
          {units.length > 1 ? (
            <select name="vehicle_id" defaultValue={truck?.id ?? ""} className="field">
              {units.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}{v.kind === "trailer" ? " (причіп)" : ""}</option>)}
            </select>
          ) : (
            <input type="hidden" name="vehicle_id" value={truck?.id ?? ""} />
          )}
          <input name="description" required placeholder="За що: мийка, лампа, стоянка…" className="field" />
          <div>
            <label className="label">Фото чека (обов&apos;язково)</label>
            <FileInput name="receipt" label="Фото чека" accept="image/*,application/pdf" capture="environment" />
          </div>
          <fieldset className="space-y-1.5 rounded-2xl bg-zinc-50 p-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="receipt_mode" value="receipt" defaultChecked className="size-4" /> Є чек, фото вище</label>
            <label className="flex items-center gap-2"><input type="radio" name="receipt_mode" value="later" className="size-4" /> Чек є, надішлю пізніше</label>
            <label className="flex items-center gap-2"><input type="radio" name="receipt_mode" value="not_given" className="size-4" /> Чека не дали: фото покупки чи місця вище</label>
            <input name="no_receipt_reason" placeholder="Чому без чека: готівка на трасі, СТО без документів…" className="field mt-1 bg-white text-xs" />
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="payer" value="driver" className="size-4" /> За мій рахунок (фірма не повертає)</label>
          <PendingButton className="btn w-full py-3">Надіслати на затвердження</PendingButton>
        </form>
      </section>

      <section className="tile p-4">
        <div className="text-sm text-zinc-500">{bal >= 0 ? "Фірма винна вам" : "Ви винні фірмі"}</div>
        <div className={`text-3xl font-semibold tabular-nums ${bal < 0 ? "text-rose-600" : ""}`}>{uah(Math.abs(bal))}</div>
        <div className="mb-3 text-xs text-zinc-500">без нарахування за км цього місяця</div>
        <details>
          <summary className="cursor-pointer text-sm font-medium">Попередній розрахунок за місяць: {uah(p.closing)}</summary>
          <p className="mt-2 text-xs text-zinc-500">Км {p.km_source === "screens" ? "з ваших скрінів" : "з таблиць НЕО-ТРАНС"}</p>
          <div className="mt-1"><PayFormula p={p} /></div>
          <PayslipTable p={p} />
        </details>
      </section>

      <section className="tile p-4">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold"><Route className="size-5 text-zinc-500" /> Км на зарплату</h2>
        <form action={driverKmReport} className="space-y-3">
          <div>
            <label className="label">Скільки км</label>
            <input name="km" inputMode="numeric" required placeholder="напр. 11 240" className="field text-lg" />
          </div>
          <FileInput name="screenshot" accept="image/*" required label="Скрін з програми Нової пошти" />
          {npOffset && (
            <div className="space-y-2 rounded-2xl bg-zinc-50 p-3">
              <div>
                <label className="label">Скільки Нова пошта виплатила вам сама, ₴</label>
                <input name="np_paid" inputMode="decimal" required placeholder="0, якщо нічого" className="field text-lg" />
              </div>
              <FileInput name="np_screenshot" accept="image/*" label="Скрін виплати від пошти (щоб сума збігалась)" />
              <p className="text-xs text-zinc-500">Ми рахуємо км × {p.km_rate ?? "ставка"} ₴ і віднімаємо те, що вже заплатила пошта. Решту доплачуємо ми.</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">З</label><input name="from" type="date" required defaultValue={`${month}-01`} max={d.today} className="field" /></div>
            <div><label className="label">По</label><input name="to" type="date" required defaultValue={d.today} max={d.today} className="field" /></div>
          </div>
          <fieldset className="group/pay space-y-2">
            <legend className="label">Як видати зарплату</legend>
            <div className="grid grid-cols-2 gap-2">
              {([["cash", "Готівкою", Banknote], ["card", "На карту", CreditCard]] as const).map(([v, l, I]) => (
                <label key={v} className="cursor-pointer">
                  <input type="radio" name="pay_method" value={v} defaultChecked={(x.pay_method ?? "cash") === v} className="peer sr-only" />
                  <span className="flex items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-sm font-medium transition peer-checked:border-zinc-900 peer-checked:bg-zinc-900 peer-checked:text-white">
                    <I className="size-4" /> {l}
                  </span>
                </label>
              ))}
            </div>
            <div className="hidden space-y-2 group-has-[input[value=card]:checked]/pay:block">
              <input name="card_number" inputMode="numeric" autoComplete="cc-number" defaultValue={x.card_number ?? ""} placeholder="Номер карти: 0000 0000 0000 0000" className="field tracking-wider tabular-nums" />
              <input name="card_holder" autoComplete="cc-name" defaultValue={x.card_holder ?? x.full_name} placeholder="ПІБ власника карти" className="field" />
            </div>
          </fieldset>
          <PendingButton className="btn w-full py-2.5">Надіслати км</PendingButton>
        </form>
        {myKm.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-zinc-600">
            {myKm.map((r) => (
              <li key={r.id}>{r.period_from && r.period_to ? `${formatDate(r.period_from).slice(0, 5)}–${formatDate(r.period_to).slice(0, 5)}` : r.month} · {Number(r.km).toLocaleString("uk-UA")} км · {r.status === "pending" ? "чекає" : r.status === "approved" ? "✓ затверджено" : "відхилено"}</li>
            ))}
          </ul>
        )}
      </section>

      {truck && (
        <section className="tile p-4">
          <h2 className="mb-2 flex items-center gap-2 text-base font-semibold"><Gauge className="size-5 text-zinc-500" /> Пробіг</h2>
          <form action={driverOdometer} className="flex gap-2">
            <input type="hidden" name="vehicle_id" value={truck.id} />
            <input name="odometer_km" inputMode="numeric" required placeholder={truck.odometer_km ? truck.odometer_km.toLocaleString("uk-UA") : "км"} className="field" />
            <PendingButton className="btn">Зберегти</PendingButton>
          </form>
        </section>
      )}

      <section id="tyre" className="tile scroll-mt-4 p-4">
        <h2 className="mb-1 flex items-center gap-2 text-base font-semibold"><LifeBuoy className="size-5 text-zinc-500" /> Колеса</h2>
        <p className="mb-3 text-xs text-zinc-500">Натисніть на колесо: побачите, яка шина стоїть, і зможете повідомити про проблему.</p>
        <div className="grid grid-cols-2 gap-3">
          {[truck, trailer].filter((u): u is NonNullable<typeof u> => Boolean(u)).map((u) => (
            <div key={u.id} className="text-center">
              <div className="mb-1 text-xs font-medium text-zinc-500">{u.kind === "truck" ? "Фура" : "Причіп"}</div>
              <TireScheme vehicle={u} tires={d.tires} events={d.tireEvents} href={(p) => `#dw-${u.id}-${p}`} compact />
            </div>
          ))}
        </div>
        {[truck, trailer].filter((u): u is NonNullable<typeof u> => Boolean(u)).flatMap((u) =>
          wheelPositions(u).map((pos) => (
            <form key={`${u.id}-${pos.code}`} id={`dw-${u.id}-${pos.code}`} action={reportTire} className="pop mt-3 hidden scroll-mt-24 space-y-2 rounded-2xl border-2 border-sky-500 bg-white p-3 target:block">
              <input type="hidden" name="vehicle_id" value={u.id} />
              <input type="hidden" name="position" value={pos.code} />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-zinc-500">{u.kind === "truck" ? "Фура" : "Причіп"} {u.plate}</div>
                  <div className="font-semibold">{pos.label}</div>
                </div>
                <a href="#tyre" className="grid size-8 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label="Закрити"><X className="size-4" /></a>
              </div>
              <WheelInfo
                tire={d.tires.find((t) => t.vehicle_id === u.id && t.position === pos.code && t.status === "on" && t.kind !== "rim")}
                rim={d.tires.find((t) => t.vehicle_id === u.id && t.position === pos.code && t.status === "on" && t.kind === "rim")}
                vehicle={u}
                compact
              />
              <div className="pt-1 text-sm font-medium">Щось не так з колесом?</div>
              <div className="flex flex-wrap gap-2">
                {([["puncture", "Пробито"], ["damage", "Пошкоджено"], ["tread", "Протектор"]] as const).map(([k, label], i) => (
                  <label key={k} className="cursor-pointer">
                    <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="peer sr-only" />
                    <span className="chip px-3 py-2 peer-checked:bg-zinc-900 peer-checked:text-white">{label}</span>
                  </label>
                ))}
              </div>
              <input name="note" placeholder="Коротко: цвях, порізи, тримає тиск…" className="field" />
              <FileInput name="photo" label="Фото" accept="image/*" capture="environment" />
              <PendingButton className="btn w-full">Надіслати адміну</PendingButton>
            </form>
          )),
        )}
        <div className="mt-2"><TireLegend /></div>
        {myTireReqs.map((r) => (
          <div key={r.id} className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-2.5 text-sm text-amber-900">
            <Clock className="mt-0.5 size-4 shrink-0" />
            <span>Заміна {r.positions.length} кол. ({r.brand ?? "шини"}) чекає погодження адміна</span>
          </div>
        ))}
        {truck && <details className="mt-3 rounded-2xl border border-zinc-200 p-3">
          <summary className="cursor-pointer text-sm font-medium">Замінили колеса? Надіслати на погодження</summary>
          <div className="pt-3">
            <ReplaceWheelsForm units={[truck, trailer].filter((u): u is NonNullable<typeof u> => Boolean(u))} tires={d.tires} events={d.tireEvents} mode="driver" />
          </div>
        </details>}
      </section>

      <section className="tile p-4">
        <h2 className="mb-2 flex items-center gap-2 text-base font-semibold"><FileText className="size-5 text-zinc-500" /> Мої документи, що скоро закінчуються</h2>
        {docs.length === 0 ? <p className="text-sm text-zinc-500">Усе в порядку на найближчі 30 днів</p> : (
          <ul className="divide-y divide-zinc-100 text-sm">
            {docs.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between gap-2 py-2">
                <span>{doc.doc_type} <span className="text-xs text-zinc-500">· {doc.vehicle_id ? vehicleName(d.vehicleById.get(doc.vehicle_id)) : "ваш"} · до {formatDate(doc.expires_on)}</span></span>
                <ExpiryBadge date={doc.expires_on} today={d.today} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="tile p-4">
        <h2 className="mb-2 text-base font-semibold">Мої записи</h2>
        <LedgerList entries={mine} vehicles={d.vehicleById} />
      </section>
    </div>
  );
}
