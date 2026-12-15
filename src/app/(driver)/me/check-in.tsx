import { FileInput } from "@/components/file-input";
import Link from "next/link";
import { ProblemForm } from "@/components/problems";
import { ExpiryBadge } from "@/components/ui";
import { uah } from "@/components/ledger";
import { checkInCheck, checkInData, checkInFinish, checkInTruck } from "@/lib/actions";
import type { AppData } from "@/lib/data";
import { formatDate, vehicleName } from "@/lib/domain";
import { HANDOVER_CHECKS } from "@/lib/labels";
import { balance } from "@/lib/payroll";
import type { Driver, Vehicle } from "@/lib/types";

const STEPS = [
  ["data", "Ви"],
  ["truck", "Машина"],
  ["check", "Огляд"],
  ["km", "Пробіг"],
] as const;

/**
 * Перший вхід водія: те саме, що в Telegram-боті. На кожному кроці є «Назад»;
 * «Скасувати» — для того, хто вже приймав машину раніше.
 */
export function CheckIn({ step, driver, truck, trailer, d, ok }: { step: string; driver: Driver; truck?: Vehicle; trailer?: Vehicle; d: AppData; ok: string }) {
  const i = STEPS.findIndex(([s]) => s === step);
  const prev = i > 0 ? `/me?step=${STEPS[i - 1][0]}` : null;
  const first = !driver.checked_in_at;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-zinc-500">{first ? "Перший вхід" : "Прийняти машину"}</p>
        <h1 className="text-2xl font-semibold tracking-tight">{driver.full_name}</h1>
      </div>

      {i >= 0 && (
        <ol className="flex gap-1 text-[11px]">
          {STEPS.map(([s, label], n) => (
            <li key={s} className={`flex-1 rounded-full px-2 py-1 text-center ${n < i ? "bg-emerald-100 text-emerald-800" : n === i ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-500"}`}>
              {n + 1}. {label}
            </li>
          ))}
        </ol>
      )}

      <section className="tile space-y-4 p-4">
        {step === "data" && (
          <form action={checkInData} className="space-y-3">
            <h2 className="text-base font-semibold">Перевірте свої дані</h2>
            <div>
              <label className="label">ПІБ</label>
              <input value={driver.full_name} readOnly className="field bg-zinc-50" />
              <p className="mt-1 text-[11px] text-zinc-500">Помилка в ПІБ? Скажіть адміну, він виправить.</p>
            </div>
            <div>
              <label className="label">Телефон</label>
              <input name="phone" type="tel" defaultValue={driver.phone ?? ""} required placeholder="+380…" className="field" />
            </div>
            <button className="btn w-full py-3">Далі</button>
          </form>
        )}

        {step === "truck" && (
          <div className="space-y-3">
            <h2 className="text-base font-semibold">Ваша машина</h2>
            {truck ? (
              <form action={checkInTruck} className="space-y-3">
                <p className="rounded-2xl bg-zinc-50 p-3 text-lg font-semibold">
                  {vehicleName(truck)}
                  {trailer ? <span className="block text-sm font-normal text-zinc-600">причіп {vehicleName(trailer)}</span> : <span className="block text-sm font-normal text-amber-700">причіп не прикріплено</span>}
                </p>
                <button name="answer" value="yes" className="btn w-full py-3">Так, це моя</button>
              </form>
            ) : (
              <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">За вами ще не закріплено фуру. Напишіть номер нижче, адмін підтвердить.</p>
            )}
            <form action={checkInTruck} className="space-y-2">
              <input type="hidden" name="answer" value="other" />
              <label className="label">{truck ? "Інша фура? Напишіть 4 цифри номера" : "4 цифри номера фури"}</label>
              <div className="flex gap-2">
                <input name="plate" inputMode="numeric" maxLength={8} required placeholder="3031" className="field" />
                <button className="btn-ghost">Надіслати</button>
              </div>
            </form>
          </div>
        )}

        {step === "wait" && (
          <div className="space-y-2 text-sm">
            <h2 className="text-base font-semibold">Чекаємо підтвердження</h2>
            <p>Адміни отримали повідомлення, що ви на {driver.requested_vehicle_id ? vehicleName(d.vehicleById.get(driver.requested_vehicle_id)) : "іншій фурі"}. Щойно вони підтвердять, відкрийте цю сторінку ще раз і продовжите з огляду машини.</p>
          </div>
        )}

        {step === "check" && truck && (
          <div className="space-y-3">
            <h2 className="text-base font-semibold">Перевірте машину</h2>
            <p className="text-sm text-zinc-600">{vehicleName(truck)}{trailer ? ` + ${vehicleName(trailer)}` : ""}. Пройдіться довкола і відмітьте, що все гаразд.</p>
            <form action={checkInCheck} className="space-y-3">
              <ul className="space-y-1.5">
                {Object.entries(HANDOVER_CHECKS).map(([k, label]) => (
                  <li key={k}>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`c_${k}`} defaultChecked className="size-4" /> {label}</label>
                  </li>
                ))}
              </ul>
              <button name="answer" value="ok" className="btn w-full bg-emerald-600 py-3 hover:bg-emerald-700">✅ Все ок</button>
            </form>
            <details className="rounded-2xl bg-rose-50 p-3">
              <summary className="cursor-pointer font-medium text-rose-700">🔴 Є проблема</summary>
              <p className="my-2 text-xs text-rose-900/80">Адміни одразу побачать. Після цього продовжите з пробігом.</p>
              <ProblemForm hasTrailer={Boolean(trailer)} back="/me?step=km" source="check" />
            </details>
          </div>
        )}

        {step === "km" && truck && (
          <form action={checkInFinish} className="space-y-3">
            <input type="hidden" name="ok" value={ok} />
            <h2 className="text-base font-semibold">Пробіг зараз</h2>
            <input name="odometer_km" inputMode="numeric" required placeholder={truck.odometer_km ? `було ${truck.odometer_km.toLocaleString("uk-UA")}` : "км з одометра"} className="field py-3 text-center text-2xl font-semibold" />
            <div>
              <label className="label">Фото одометра</label>
              <FileInput name="photo" accept="image/*" capture="environment" className="" />
            </div>
            <button className="btn w-full py-3">Прийняти машину</button>
          </form>
        )}

        {(step === "check" || step === "km") && !truck && (
          <p className="text-sm text-amber-700">Спершу адмін має закріпити за вами фуру.</p>
        )}

        <div className="flex justify-between border-t border-zinc-100 pt-3 text-sm">
          {prev ? <Link href={prev} className="text-zinc-600 underline">← Назад</Link> : step === "wait" ? <Link href="/me?step=truck" className="text-zinc-600 underline">← Назад</Link> : <span />}
          {!first && <Link href="/me" className="text-zinc-500 underline">Скасувати</Link>}
        </div>
      </section>

      {truck && (step === "km" || step === "check") && <TruckCard truck={truck} trailer={trailer} driver={driver} d={d} />}
    </div>
  );
}

/** Картка машини, яку водій бачить наприкінці прийому. */
function TruckCard({ truck, trailer, driver, d }: { truck: Vehicle; trailer?: Vehicle; driver: Driver; d: AppData }) {
  const docs = d.documents
    .filter((doc) => !doc.archived_at && doc.expires_on && (doc.vehicle_id === truck.id || (trailer && doc.vehicle_id === trailer.id)))
    .sort((a, b) => (a.expires_on! < b.expires_on! ? -1 : 1))
    .slice(0, 6);
  const left = truck.next_service_km != null && truck.odometer_km != null ? truck.next_service_km - truck.odometer_km : null;
  const bal = balance(d.ledger, driver.id);
  return (
    <section className="tile p-4 text-sm">
      <h2 className="mb-2 text-base font-semibold">Ваша машина</h2>
      <dl className="grid grid-cols-2 gap-y-1">
        <dt className="text-zinc-500">Фура</dt><dd>{vehicleName(truck)}</dd>
        <dt className="text-zinc-500">Причіп</dt><dd>{trailer ? vehicleName(trailer) : "—"}</dd>
        <dt className="text-zinc-500">До ТО</dt><dd>{left != null ? `${left.toLocaleString("uk-UA")} км` : "—"}</dd>
        <dt className="text-zinc-500">Ваш рахунок</dt><dd>{bal >= 0 ? "фірма винна " : "ви винні "}{uah(Math.abs(bal))}</dd>
      </dl>
      {docs.length > 0 && (
        <ul className="mt-3 divide-y divide-zinc-100">
          {docs.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between gap-2 py-1.5">
              <span>{doc.doc_type} <span className="text-xs text-zinc-500">до {formatDate(doc.expires_on)}</span></span>
              <ExpiryBadge date={doc.expires_on} today={d.today} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
