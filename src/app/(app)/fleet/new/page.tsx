import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { VehicleFields } from "@/components/forms";
import { Card, PageHeader } from "@/components/ui";
import { createVehicle } from "@/lib/actions";
import { loadAll } from "@/lib/data";

export default async function NewVehiclePage({ searchParams }: PageProps<"/fleet/new">) {
  const sp = await searchParams;
  const kind = sp.kind === "trailer" ? "trailer" : "truck";
  const d = await loadAll();
  return (
    <>
      <Link href="/fleet" className="mb-2 inline-block text-sm text-zinc-500 hover:underline">← Автопарк</Link>
      <PageHeader title={kind === "truck" ? "Нова фура (БДФ)" : "Новий причіп (БДФ-причіп)"} />
      <div className="mb-4 flex gap-2">
        <Link href="/fleet/new?kind=truck" className={kind === "truck" ? "btn" : "btn-ghost"}>Фура</Link>
        <Link href="/fleet/new?kind=trailer" className={kind === "trailer" ? "btn" : "btn-ghost"}>Причіп</Link>
      </div>
      <Card>
        <form action={createVehicle} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="kind" value={kind} />
          <VehicleFields truck={kind === "truck"} />
          <div>
            <label className="label">Напрямок *</label>
            <select name="direction_id" className="field" defaultValue={d.direction === "all" ? "np" : d.direction}>
              {d.directions.map((dir) => <option key={dir.id} value={dir.id}>{dir.name}</option>)}
            </select>
          </div>
          {d.owners.length > 1 && (
            <div>
              <label className="label">Власник</label>
              <select name="owner_id" className="field" defaultValue="">
                <option value="">Не вказано</option>
                {d.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </div>
          )}
          {kind === "truck" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">Пробіг, км</label>
                <input name="odometer_km" inputMode="numeric" className="field" placeholder="412500" />
              </div>
              <div>
                <label className="label">Наступне ТО на, км</label>
                <input name="next_service_km" inputMode="numeric" className="field" />
              </div>
            </div>
          )}
          <div className="sm:col-span-2">
            <PendingButton className="btn">Додати</PendingButton>
            <p className="mt-2 text-xs text-zinc-500">Водіїв і причіп можна закріпити в картці після збереження.</p>
          </div>
        </form>
      </Card>
    </>
  );
}
