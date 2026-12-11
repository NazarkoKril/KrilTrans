import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { createVehicle } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { VEHICLE_KIND } from "@/lib/labels";

export default async function NewVehiclePage() {
  const d = await loadAll();
  return (
    <>
      <Link href="/fleet" className="mb-2 inline-block text-sm text-zinc-500 hover:underline">← Автопарк</Link>
      <PageHeader title="Нова техніка" />
      <Card>
        <form action={createVehicle} className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Держномер *</label>
            <input name="plate" required className="field" placeholder="BC 3031 HI" />
          </div>
          <div>
            <label className="label">Як називаєте між собою</label>
            <input name="short_code" className="field" placeholder="3031" />
          </div>
          <div>
            <label className="label">Тип</label>
            <select name="kind" className="field">
              {Object.entries(VEHICLE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Напрямок *</label>
            <select name="direction_id" className="field" defaultValue={d.direction === "all" ? "np" : d.direction}>
              {d.directions.map((dir) => <option key={dir.id} value={dir.id}>{dir.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Марка</label>
            <input name="make" className="field" placeholder="DAF" />
          </div>
          <div>
            <label className="label">Модель</label>
            <input name="model" className="field" placeholder="XF 480" />
          </div>
          <div>
            <label className="label">Рік</label>
            <input name="year" inputMode="numeric" className="field" />
          </div>
          <div>
            <label className="label">VIN</label>
            <input name="vin" className="field" />
          </div>
          <div>
            <label className="label">Пробіг, км</label>
            <input name="odometer_km" inputMode="numeric" className="field" />
          </div>
          <div>
            <label className="label">Наступне ТО на, км</label>
            <input name="next_service_km" inputMode="numeric" className="field" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Водій</label>
            <select name="current_driver_id" className="field">
              <option value="">— немає —</option>
              {d.drivers.map((dr) => <option key={dr.id} value={dr.id}>{dr.full_name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <button className="btn">Додати</button>
          </div>
        </form>
      </Card>
    </>
  );
}
