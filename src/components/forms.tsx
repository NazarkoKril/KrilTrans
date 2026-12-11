import {
  createDocument,
  createEvent,
  createExpense,
  createMileage,
  replaceDocument,
} from "@/lib/actions";
import {
  DRIVER_DOC_TYPES,
  EVENT_KIND,
  EXPENSE_CATEGORY,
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
            <optgroup label="Фури">
              {vehicles.map((v) => <option key={v.id} value={`vehicle:${v.id}`}>{v.plate}</option>)}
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
      <div>
        <label className="label">Діє до</label>
        <input name="expires_on" type="date" className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Файл (фото або PDF)</label>
        <input name="file" type="file" accept="image/*,application/pdf" capture="environment" className="field" />
      </div>
      <div className="sm:col-span-2">
        <button className="btn">Зберегти документ</button>
      </div>
    </form>
  );
}

export function ReplaceDocumentForm({ doc, back }: { doc: DocumentRecord; back?: string }) {
  return (
    <form action={replaceDocument} className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="id" value={doc.id} />
      {back && <input type="hidden" name="back" value={back} />}
      <div>
        <label className="label">Новий номер</label>
        <input name="number" defaultValue={doc.number ?? ""} className="field" />
      </div>
      <div>
        <label className="label">Діє до</label>
        <input name="expires_on" type="date" className="field" required />
      </div>
      <div>
        <label className="label">Новий файл</label>
        <input name="file" type="file" accept="image/*,application/pdf" className="field" />
      </div>
      <button className="btn">Замінити</button>
    </form>
  );
}

export function ExpenseForm({
  vehicles,
  directions,
  vehicleId,
  back,
}: {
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
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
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
          {Object.entries(EXPENSE_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Сума</label>
        <input name="amount" inputMode="decimal" className="field" required placeholder="0" />
      </div>
      <div>
        <label className="label">Дата</label>
        <input name="spent_on" type="date" className="field" />
      </div>
      <div>
        <label className="label">Опис</label>
        <input name="description" className="field" placeholder="напр. заправка WOG" />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="deduct_from_driver" className="size-4" />
        Вирахувати з зарплати водія
      </label>
      <div className="sm:col-span-2">
        <button className="btn">Додати витрату</button>
      </div>
    </form>
  );
}

export function MileageForm({ vehicles, vehicleId, back }: { vehicles: Vehicle[]; vehicleId?: string; back?: string }) {
  return (
    <form action={createMileage} className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
      {back && <input type="hidden" name="back" value={back} />}
      {vehicleId ? (
        <input type="hidden" name="vehicle_id" value={vehicleId} />
      ) : (
        <div>
          <label className="label">Фура</label>
          <select name="vehicle_id" className="field">
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="label">Дата</label>
        <input name="on_date" type="date" className="field" />
      </div>
      <div>
        <label className="label">Км</label>
        <input name="km" inputMode="numeric" className="field" required />
      </div>
      <button className="btn">Додати пробіг</button>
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
          {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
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
        <button className="btn">Додати в календар</button>
      </div>
    </form>
  );
}
