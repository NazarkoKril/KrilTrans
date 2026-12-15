import { FileInput } from "@/components/file-input";
import { ExpiryBadge } from "@/components/ui";
import { LedgerList, PayslipTable, uah } from "@/components/ledger";
import { TireLegend, TireScheme } from "@/components/tire-scheme";
import { ProblemForm, ProblemItem } from "@/components/problems";
import { WheelInfo } from "@/components/wheel-info";
import { CheckIn } from "./check-in";
import { driverAttachReceipt, driverKmReport, driverOdometer, driverReportPayment, reportTire } from "@/lib/actions";
import { wheelPositions } from "@/lib/tires";
import { loadAll } from "@/lib/data";
import { daysBetween, formatDate, vehicleName } from "@/lib/domain";
import { balance, draftPayslip } from "@/lib/payroll";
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
  const myProblems = d.problems.filter((p) => p.status === "open" && (p.driver_id === x.id || (truck && p.vehicle_id === truck.id)));
  const waitingReceipt = d.ledger.filter((e) => e.driver_id === x.id && e.no_receipt === "later" && !e.receipt_path && e.status !== "rejected");
  const myKm = d.kmReports.filter((r) => r.driver_id === x.id).slice(0, 5);
  const month = d.today.slice(0, 7);
  const p = draftPayslip(x, month, { ledger: d.ledger, acts: d.acts, actLines: d.actLines, allVehicles: d.allVehicles, handovers: d.handovers, kmReports: d.kmReports });
  const bal = balance(d.ledger, x.id);
  const mine = d.ledger.filter((e) => e.driver_id === x.id).slice(0, 15);
  const docs = d.documents
    .filter((doc) => !doc.archived_at && doc.expires_on && (doc.driver_id === x.id || (truck && doc.vehicle_id === truck.id) || (trailer && doc.vehicle_id === trailer.id)))
    .filter((doc) => daysBetween(d.today, doc.expires_on!) <= 30)
    .sort((a, b) => (a.expires_on! < b.expires_on! ? -1 : 1));
  const [tyreVehicle, tyrePos] = typeof sp.tyre === "string" ? sp.tyre.split(":") : [null, null];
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
          }[String(sp.sent)] ?? "✓ Надіслано. Чекає на затвердження адміна, відповідь побачите тут."}
        </p>
      )}

      {myProblems.length > 0 && (
        <section className="space-y-2">
          {myProblems.map((p) => <ProblemItem key={p.id} p={p} vehicles={d.vehicleById} drivers={d.driverById} back="/me" />)}
        </section>
      )}

      {truck && (
        <details className="tile p-4" open={sp.problem === "1"}>
          <summary className="cursor-pointer text-base font-semibold text-rose-700">🔴 Проблема з машиною</summary>
          <div className="mt-3"><ProblemForm hasTrailer={Boolean(trailer)} back="/me?sent=problem" /></div>
        </details>
      )}

      {waitingReceipt.length > 0 && (
        <section className="tile border-l-4 border-amber-400 p-4">
          <h2 className="mb-2 text-base font-semibold">🧾 Дошліть чек</h2>
          <div className="space-y-2">
            {waitingReceipt.map((e) => (
              <form key={e.id} action={driverAttachReceipt} className="rounded-2xl bg-zinc-50 p-3 text-sm">
                <input type="hidden" name="id" value={e.id} />
                <div className="mb-2">{formatDate(e.on_date)} · {e.description} · <b>{uah(Number(e.amount))}</b></div>
                <div className="flex gap-2">
                  <FileInput name="receipt" accept="image/*,application/pdf" capture="environment" required className="" />
                  <button className="btn">Додати</button>
                </div>
              </form>
            ))}
          </div>
        </section>
      )}

      <section className="tile p-4">
        <h2 className="mb-3 text-base font-semibold">💸 Я заплатив</h2>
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
            <FileInput name="receipt" accept="image/*,application/pdf" capture="environment" className="" />
          </div>
          <fieldset className="space-y-1.5 rounded-2xl bg-zinc-50 p-3 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="receipt_mode" value="receipt" defaultChecked className="size-4" /> Є чек, фото вище</label>
            <label className="flex items-center gap-2"><input type="radio" name="receipt_mode" value="later" className="size-4" /> Чек є, надішлю пізніше</label>
            <label className="flex items-center gap-2"><input type="radio" name="receipt_mode" value="not_given" className="size-4" /> Чека не дали: фото покупки чи місця вище</label>
            <input name="no_receipt_reason" placeholder="Чому без чека: готівка на трасі, СТО без документів…" className="field mt-1 bg-white text-xs" />
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="payer" value="driver" className="size-4" /> За мій рахунок (фірма не повертає)</label>
          <button className="btn w-full py-3">Надіслати на затвердження</button>
        </form>
      </section>

      <section className="tile p-4">
        <div className="text-sm text-zinc-500">{bal >= 0 ? "Фірма винна вам" : "Ви винні фірмі"}</div>
        <div className={`text-3xl font-semibold tabular-nums ${bal < 0 ? "text-rose-600" : ""}`}>{uah(Math.abs(bal))}</div>
        <div className="mb-3 text-xs text-zinc-500">без нарахування за км цього місяця</div>
        <details>
          <summary className="cursor-pointer text-sm font-medium">Попередній розрахунок за місяць: {uah(p.closing)}</summary>
          <p className="my-2 text-xs text-zinc-500">{p.km.toLocaleString("uk-UA")} км {p.km_source === "screens" ? "з ваших скрінів" : "з таблиць НЕО-ТРАНС"} × {p.km_rate ?? "—"} ₴</p>
          <PayslipTable p={p} />
        </details>
      </section>

      <section className="tile p-4">
        <h2 className="mb-1 text-base font-semibold">📸 Мої км за місяць</h2>
        <p className="mb-3 text-xs text-zinc-500">Якщо таблиці від НЕО-ТРАНС немає, надішліть скрін із програми, де видно ваші км. Якщо на фурі двоє, кожен шле свій.</p>
        <form action={driverKmReport} className="space-y-2">
          <div className="flex gap-2">
            <input name="km" inputMode="numeric" required placeholder="км" className="field" />
            <input name="month" type="month" defaultValue={month} className="field w-40" />
          </div>
          <FileInput name="screenshot" accept="image/*" required className="" />
          <input name="note" placeholder="Період, напр. 1–15 грудня" className="field" />
          <button className="btn w-full">Надіслати км</button>
        </form>
        {myKm.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-zinc-600">
            {myKm.map((r) => (
              <li key={r.id}>{r.month} · {Number(r.km).toLocaleString("uk-UA")} км · {r.status === "pending" ? "чекає" : r.status === "approved" ? "✓ затверджено" : "відхилено"}</li>
            ))}
          </ul>
        )}
      </section>

      {truck && (
        <section className="tile p-4">
          <h2 className="mb-2 text-base font-semibold">⏱ Пробіг</h2>
          <form action={driverOdometer} className="flex gap-2">
            <input type="hidden" name="vehicle_id" value={truck.id} />
            <input name="odometer_km" inputMode="numeric" required placeholder={truck.odometer_km ? truck.odometer_km.toLocaleString("uk-UA") : "км"} className="field" />
            <button className="btn">Зберегти</button>
          </form>
        </section>
      )}

      <section id="tyre" className="tile scroll-mt-4 p-4">
        <h2 className="mb-1 text-base font-semibold">🛞 Колеса</h2>
        <p className="mb-3 text-xs text-zinc-500">Пробили чи пошкодили колесо? Натисніть на нього на схемі, додайте фото і надішліть.</p>
        <div className="grid grid-cols-2 gap-3">
          {[truck, trailer].filter((u): u is NonNullable<typeof u> => Boolean(u)).map((u) => (
            <div key={u.id} className="text-center">
              <TireScheme vehicle={u} tires={d.tires} events={d.tireEvents} href={(p) => `/me?tyre=${u.id}:${p}#tyre`} selected={tyreVehicle === u.id ? tyrePos : null} compact />
              <div className="mt-1 text-xs text-zinc-500">{u.kind === "truck" ? "Фура" : "Причіп"}</div>
            </div>
          ))}
        </div>
        {tyrePos && tyreVehicle && (
          <form action={reportTire} className="mt-3 space-y-2 rounded-2xl bg-zinc-50 p-3">
            <input type="hidden" name="vehicle_id" value={tyreVehicle} />
            <input type="hidden" name="position" value={tyrePos} />
            <div className="text-sm font-medium">{wheelPositions(d.vehicleById.get(tyreVehicle)!).find((p) => p.code === tyrePos)?.label}</div>
            <WheelInfo
              tire={d.tires.find((t) => t.vehicle_id === tyreVehicle && t.position === tyrePos && t.status === "on" && t.kind !== "rim")}
              rim={d.tires.find((t) => t.vehicle_id === tyreVehicle && t.position === tyrePos && t.status === "on" && t.kind === "rim")}
              vehicle={d.vehicleById.get(tyreVehicle)!}
              compact
            />
            <div className="flex flex-wrap gap-2">
              {([["puncture", "Пробито"], ["damage", "Пошкоджено"], ["tread", "Протектор"]] as const).map(([k, label], i) => (
                <label key={k} className="cursor-pointer">
                  <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="peer sr-only" />
                  <span className="chip px-3 py-2 peer-checked:bg-zinc-900 peer-checked:text-white">{label}</span>
                </label>
              ))}
            </div>
            <input name="note" placeholder="Коротко: цвях, порізи, тримає тиск…" className="field" />
            <FileInput name="photo" accept="image/*" capture="environment" className="" />
            <button className="btn w-full">Надіслати</button>
          </form>
        )}
        <div className="mt-2"><TireLegend /></div>
      </section>

      <section className="tile p-4">
        <h2 className="mb-2 text-base font-semibold">📄 Документи, що скоро закінчуються</h2>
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
