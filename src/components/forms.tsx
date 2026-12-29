import { PendingButton } from "@/components/pending-button";
import { wallets } from "@/lib/labels";
import { FileInput } from "@/components/file-input";
import {
  createDocument,
  createEvent,
  createExpense,
  createHandover,
  createIncome,
  replaceDocument,
  setKmRate,
  updateVehicleData,
} from "@/lib/actions";
import { addDays, todayKyiv, vehicleName } from "@/lib/domain";
import {
  COUPLING,
  DRIVER_DOC_TYPES,
  EVENT_KIND,
  EXPENSE_CHOICES,
  HANDOVER_CHECKS,
  VEHICLE_DOC_TYPES,
} from "@/lib/labels";
import type { Direction, DocumentRecord, Driver, Vehicle } from "@/lib/types";

/** Додати документ. `owner` = "vehicle:<id>" або "driver:<id>", або вибір зі списку. */
export function DocumentForm({
  owner,
  vehicles = [],
  drivers = [],
  back,
}: {
  owner?: string;
  vehicles?: Vehicle[];
  drivers?: Driver[];
  back?: string;
}) {
  const types = owner?.startsWith("driver") ? DRIVER_DOC_TYPES : owner ? VEHICLE_DOC_TYPES : [...VEHICLE_DOC_TYPES, ...DRIVER_DOC_TYPES];
  return (
    <form action={createDocument} className="grid gap-3 sm:grid-cols-2">
      {back && <input type="hidden" name="back" value={back} />}
      {owner ? (
        <input type="hidden" name="owner" value={owner} />
      ) : (
        <div className="sm:col-span-2">
          <label className="label">Чий документ</label>
          <select name="owner" className="field" required>
            <optgroup label="Фури і причепи">
              {vehicles.map((v) => <option key={v.id} value={`vehicle:${v.id}`}>{vehicleName(v)}</option>)}
            </optgroup>
            <optgroup label="Водії">
              {drivers.map((d) => <option key={d.id} value={`driver:${d.id}`}>{d.full_name}</option>)}
            </optgroup>
          </select>
        </div>
      )}
      <div>
        <label className="label">Тип документа</label>
        <select name="doc_type" className="field">
          {types.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Або свій тип</label>
        <input name="doc_type_custom" className="field" placeholder="напр. Дозвіл ЄКМТ" />
      </div>
      <div>
        <label className="label">Номер</label>
        <input name="number" className="field" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Діє з</label>
          <input name="issued_on" type="date" className="field" />
        </div>
        <div>
          <label className="label">Діє до</label>
          <input name="expires_on" type="date" className="field" />
        </div>
      </div>
      <div className="sm:col-span-2">
        <label className="label">Файл (фото або PDF)</label>
        <FileInput name="file" accept="image/*,application/pdf" capture="environment" />
      </div>
      <div className="sm:col-span-2">
        <PendingButton className="btn">Зберегти документ</PendingButton>
      </div>
    </form>
  );
}

export function ReplaceDocumentForm({ doc, back }: { doc: DocumentRecord; back?: string }) {
  return (
    <form action={replaceDocument} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="id" value={doc.id} />
      {back && <input type="hidden" name="back" value={back} />}
      <div>
        <label className="label">Новий номер</label>
        <input name="number" defaultValue={doc.number ?? ""} className="field" />
      </div>
      <div>
        <label className="label">Діє з</label>
        <input name="issued_on" type="date" className="field" />
      </div>
      <div>
        <label className="label">Діє до</label>
        <input name="expires_on" type="date" className="field" required />
      </div>
      <div>
        <label className="label">Новий файл</label>
        <FileInput name="file" accept="image/*,application/pdf" />
      </div>
      <PendingButton className="btn">Замінити</PendingButton>
    </form>
  );
}

export function ExpenseForm({
  vehicles,
  directions,
  vehicleId,
  back,
  org,
}: {
  org: string;
  vehicles: Vehicle[];
  directions: Direction[];
  vehicleId?: string;
  back?: string;
}) {
  return (
    <form action={createExpense} className="grid gap-3 sm:grid-cols-2">
      {back && <input type="hidden" name="back" value={back} />}
      {vehicleId ? (
        <input type="hidden" name="vehicle_id" value={vehicleId} />
      ) : (
        <>
          <div>
            <label className="label">Фура</label>
            <select name="vehicle_id" className="field">
              <option value="">— без фури (загальні) —</option>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Напрямок (для витрат без фури)</label>
            <select name="direction_id" className="field">
              {directions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
        </>
      )}
      <div>
        <label className="label">Категорія</label>
        <select name="category" className="field">
          {EXPENSE_CHOICES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Сума</label>
        <input name="amount" inputMode="decimal" className="field" required placeholder="напр. 12500 або 12 500,50" />
      </div>
      <div>
        <label className="label">Дата</label>
        <input name="spent_on" type="date" className="field" />
      </div>
      <div>
        <label className="label">Опис</label>
        <input name="description" className="field" placeholder="напр. фонарь задній" />
      </div>
      <div>
        <label className="label">Постачальник чи СТО</label>
        <input name="supplier" className="field" placeholder="напр. СТО Захід" />
      </div>
      <div>
        <label className="label">Звідки платили</label>
        <input name="wallet" list="wallets" className="field" placeholder={`напр. ${wallets(org)[0]}`} />
        <datalist id="wallets">{wallets(org).map((w) => <option key={w} value={w} />)}</datalist>
      </div>
      <div className="sm:col-span-2">
        <label className="label">Фото чека чи рахунку</label>
        <FileInput name="receipt" label="Фото чека" accept="image/*,application/pdf" capture="environment" />
        <p className="mt-1 text-xs text-zinc-500">Без файлу витрата запишеться з позначкою «без документа».</p>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="unpaid" className="size-4" />
        Ще не оплачено (в борг)
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="deduct_from_driver" className="size-4" />
        Вирахувати з зарплати водія
      </label>
      <div className="sm:col-span-2">
        <PendingButton className="btn">Додати витрату</PendingButton>
      </div>
    </form>
  );
}

/** Дохід за тиждень: закриті Новою поштою км і сума зі звіту. */
export function IncomeForm({ vehicles, vehicleId, back }: { vehicles: Vehicle[]; vehicleId?: string; back?: string }) {
  const today = todayKyiv();
  return (
    <form action={createIncome} className="grid gap-3 sm:grid-cols-2">
      {back && <input type="hidden" name="back" value={back} />}
      {vehicleId ? (
        <input type="hidden" name="vehicle_id" value={vehicleId} />
      ) : (
        <div className="sm:col-span-2">
          <label className="label">Фура</label>
          <select name="vehicle_id" className="field">
            {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:col-span-2">
        <div>
          <label className="label">Тиждень з</label>
          <input name="period_from" type="date" defaultValue={addDays(today, -6)} className="field" />
        </div>
        <div>
          <label className="label">по</label>
          <input name="period_to" type="date" defaultValue={today} className="field" />
        </div>
      </div>
      <div>
        <label className="label">Закриті км</label>
        <input name="km" inputMode="numeric" className="field" required placeholder="напр. 3850" />
      </div>
      <div>
        <label className="label">Сума зі звіту (якщо є)</label>
        <input name="amount" inputMode="decimal" className="field" placeholder="напр. 161700" />
      </div>
      <p className="text-xs text-zinc-500 sm:col-span-2">
        Пишіть просто число: <b>3850</b>. Пробіли й кома теж підійдуть (<b>3 850</b>, <b>161 700,50</b>).
        Якщо суму не вказати, вона порахується як км × ставка.
      </p>
      <div className="sm:col-span-2">
        <PendingButton className="btn">Додати дохід</PendingButton>
      </div>
    </form>
  );
}

/** Ставка за км: на всі машини напрямку або на одну. */
export function RateForm({ direction, vehicles }: { direction: Direction; vehicles: Vehicle[] }) {
  return (
    <form action={setKmRate} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="direction_id" value={direction.id} />
      <div>
        <label className="label">Для кого</label>
        <select name="vehicle_id" className="field">
          <option value="">Усі машини напрямку</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
        </select>
      </div>
      <div>
        <label className="label">{direction.currency} за км</label>
        <input name="rate_per_km" inputMode="decimal" className="field" required placeholder="42" />
      </div>
      <div>
        <label className="label">Діє з</label>
        <input name="valid_from" type="date" className="field" />
      </div>
      <PendingButton className="btn">Зберегти</PendingButton>
    </form>
  );
}

/** Редагування даних фури або причепа. */
export function VehicleDataForm({ vehicle }: { vehicle?: Vehicle }) {
  const v = vehicle;
  const truck = !v || v.kind === "truck";
  return (
    <form action={updateVehicleData} className="grid gap-3 sm:grid-cols-2">
      {v && <input type="hidden" name="id" value={v.id} />}
      <input type="hidden" name="kind" value={v?.kind ?? "truck"} />
      <VehicleFields vehicle={v} truck={truck} />
      <div className="sm:col-span-2"><PendingButton className="btn">Зберегти дані</PendingButton></div>
    </form>
  );
}

export function VehicleFields({ vehicle: v, truck }: { vehicle?: Vehicle; truck: boolean }) {
  return (
    <>
      <div>
        <label className="label">Держномер *</label>
        <input name="plate" required defaultValue={v?.plate} className="field" placeholder="BC 3031 HI" />
      </div>
      <div>
        <label className="label">Псевдонім</label>
        <input name="alias" defaultValue={v?.alias ?? ""} className="field" placeholder={truck ? "напр. Біла" : "напр. П-01"} />
      </div>
      <div>
        <label className="label">Марка</label>
        <input name="make" defaultValue={v?.make ?? ""} className="field" placeholder={truck ? "DAF" : "Krone"} />
      </div>
      <div>
        <label className="label">Модель</label>
        <input name="model" defaultValue={v?.model ?? ""} className="field" placeholder={truck ? "XF" : "BDF Tandem"} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">Рік</label>
          <input name="year" inputMode="numeric" defaultValue={v?.year ?? ""} className="field" />
        </div>
        <div>
          <label className="label">Колір</label>
          <input name="color" defaultValue={v?.color ?? ""} className="field" placeholder="Білий" list="colors" />
          <datalist id="colors">{["Білий", "Сріблястий", "Сірий", "Синій", "Червоний", "Чорний"].map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      </div>
      <div>
        <label className="label">VIN</label>
        <input name="vin" defaultValue={v?.vin ?? ""} className="field" />
      </div>
      {truck ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">Потужність, к.с.</label>
              <input name="power_hp" inputMode="numeric" defaultValue={v?.power_hp ?? ""} className="field" placeholder="480" />
            </div>
            <div>
              <label className="label">AdBlue</label>
              <select name="adblue" defaultValue={v?.adblue == null ? "" : v.adblue ? "yes" : "no"} className="field">
                <option value="">—</option>
                <option value="yes">Є</option>
                <option value="no">Немає</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">Бак 1, л</label>
              <input name="tank1_l" inputMode="numeric" defaultValue={v?.tank1_l ?? ""} className="field" placeholder="430" />
            </div>
            <div>
              <label className="label">Бак 2, л</label>
              <input name="tank2_l" inputMode="numeric" defaultValue={v?.tank2_l ?? ""} className="field" placeholder="немає" />
            </div>
          </div>
          <div>
            <label className="label">GPS</label>
            <select name="gps_source" defaultValue={v?.gps_source ?? ""} className="field">
              <option value="">—</option>
              <option value="freetrack">FreeTrack</option>
              <option value="wialon">Wialon</option>
            </select>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="label">Осей</label>
            <input name="axles" inputMode="numeric" defaultValue={v?.axles ?? ""} className="field" placeholder="2" />
          </div>
          <div>
            <label className="label">З’єднання</label>
            <select name="coupling" defaultValue={v?.coupling ?? ""} className="field">
              <option value="">—</option>
              {Object.entries(COUPLING).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
        </div>
      )}
      <div className="sm:col-span-2">
        <label className="label">Фото</label>
        <FileInput name="photo" accept="image/*" />
      </div>
    </>
  );
}

/** Передача машини: новий екіпаж, пробіг, чек-лист, фото й відео. */
export function HandoverForm({ vehicle, drivers }: { vehicle: Vehicle; drivers: Driver[] }) {
  return (
    <form action={createHandover} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="vehicle_id" value={vehicle.id} />
      <div>
        <label className="label">Новий водій 1</label>
        <select name="to_driver_1" className="field" required>
          <option value="">—</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Новий водій 2 (якщо є)</label>
        <select name="to_driver_2" className="field">
          <option value="">—</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Дата</label>
        <input name="handed_on" type="date" defaultValue={todayKyiv()} className="field" />
      </div>
      <div>
        <label className="label">Пробіг на одометрі, км</label>
        <input name="odometer_km" inputMode="numeric" defaultValue={vehicle.odometer_km ?? ""} className="field" />
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="label">Перевірено</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {Object.entries(HANDOVER_CHECKS).map(([k, l]) => (
            <label key={k} className="flex items-center gap-2 rounded-lg bg-zinc-50 px-2.5 py-2 text-sm">
              <input type="checkbox" name={`check_${k}`} className="size-4 accent-emerald-600" defaultChecked />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <label className="label">Пошкодження, зауваження</label>
        <textarea name="notes" rows={3} className="field" placeholder="напр. подряпина на правих дверях" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Фото і відео пошкоджень</label>
        <FileInput name="media" accept="image/*,video/*" multiple />
      </div>
      <div className="sm:col-span-2"><PendingButton className="btn">Зберегти передачу</PendingButton></div>
    </form>
  );
}

export function EventForm({
  vehicles,
  drivers,
  vehicleId,
  driverId,
  back,
}: {
  vehicles: Vehicle[];
  drivers: Driver[];
  vehicleId?: string;
  driverId?: string;
  back?: string;
}) {
  return (
    <form action={createEvent} className="grid gap-3 sm:grid-cols-2">
      {back && <input type="hidden" name="back" value={back} />}
      <div>
        <label className="label">Що</label>
        <select name="kind" className="field">
          {Object.entries(EVENT_KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Назва</label>
        <input name="title" className="field" required placeholder="напр. Ремонт коробки" />
      </div>
      <div>
        <label className="label">Фура</label>
        <select name="vehicle_id" className="field" defaultValue={vehicleId ?? ""}>
          <option value="">—</option>
          {vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Водій</label>
        <select name="driver_id" className="field" defaultValue={driverId ?? ""}>
          <option value="">—</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
        </select>
      </div>
      <div>
        <label className="label">З</label>
        <input name="starts_on" type="date" className="field" required />
      </div>
      <div>
        <label className="label">По (необов&apos;язково)</label>
        <input name="ends_on" type="date" className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Примітка</label>
        <input name="notes" className="field" placeholder="напр. хто заміняє водія" />
      </div>
      <div className="sm:col-span-2">
        <PendingButton className="btn">Додати в календар</PendingButton>
      </div>
    </form>
  );
}
