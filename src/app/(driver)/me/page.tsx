import { ExpiryBadge } from "@/components/ui";
import { LedgerList, PayslipTable, uah } from "@/components/ledger";
import { driverOdometer, driverReportPayment } from "@/lib/actions";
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
  const month = d.today.slice(0, 7);
  const p = draftPayslip(x, month, { ledger: d.ledger, acts: d.acts, actLines: d.actLines, allVehicles: d.allVehicles, handovers: d.handovers });
  const bal = balance(d.ledger, x.id);
  const mine = d.ledger.filter((e) => e.driver_id === x.id).slice(0, 15);
  const docs = d.documents
    .filter((doc) => !doc.archived_at && doc.expires_on && (doc.driver_id === x.id || (truck && doc.vehicle_id === truck.id) || (trailer && doc.vehicle_id === trailer.id)))
    .filter((doc) => daysBetween(d.today, doc.expires_on!) <= 30)
    .sort((a, b) => (a.expires_on! < b.expires_on! ? -1 : 1));
  const units = [truck, trailer, ...d.vehicles.filter((v) => v.id !== truck?.id)].filter((v): v is NonNullable<typeof v> => Boolean(v));

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-zinc-500">Привіт,</p>
        <h1 className="text-2xl font-semibold tracking-tight">{x.full_name}</h1>
        {truck && <p className="text-sm text-zinc-600">Фура {vehicleName(truck)}{trailer ? ` · причіп ${vehicleName(trailer)}` : ""}</p>}
      </div>

      {sp.sent && (
        <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">
          {sp.sent === "km" ? "✓ Пробіг збережено." : "✓ Надіслано. Чекає на затвердження адміна, відповідь побачите тут."}
        </p>
      )}

      <section className="tile p-4">
        <h2 className="mb-3 text-base font-semibold">💸 Я заплатив</h2>
        <form action={driverReportPayment} className="space-y-3">
          <input name="amount" inputMode="decimal" required placeholder="Сума, ₴" className="field py-3 text-center text-2xl font-semibold" />
          <select name="vehicle_id" defaultValue={truck?.id ?? ""} className="field">
            {units.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}{v.kind === "trailer" ? " (причіп)" : ""}</option>)}
          </select>
          <input name="description" required placeholder="За що: мийка, лампа, стоянка…" className="field" />
          <div>
            <label className="label">Фото чека</label>
            <input name="receipt" type="file" accept="image/*" capture="environment" className="field" />
          </div>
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
          <p className="my-2 text-xs text-zinc-500">{p.km.toLocaleString("uk-UA")} км з актів × {p.km_rate ?? "—"} ₴</p>
          <PayslipTable p={p} />
        </details>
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
