import { Container, Truck } from "lucide-react";
import { ExpiryBadge } from "@/components/ui";
import type { AppData } from "@/lib/data";
import { formatDate } from "@/lib/domain";
import { COUPLING } from "@/lib/labels";
import type { Vehicle } from "@/lib/types";

const km = (n: number | null | undefined) => (n != null ? `${n.toLocaleString("uk-UA")} км` : "—");

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <dt className="text-zinc-500">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

/** Коротко про фуру і причіп водія: що за машини, пробіг, ТО, документи. */
export function RigCard({ truck, trailer, d }: { truck?: Vehicle; trailer?: Vehicle; d: AppData }) {
  if (!truck && !trailer) return null;
  const left = truck?.next_service_km != null && truck.odometer_km != null ? truck.next_service_km - truck.odometer_km : null;
  const docs = d.documents
    .filter((doc) => !doc.archived_at && doc.expires_on && (doc.vehicle_id === truck?.id || doc.vehicle_id === trailer?.id))
    .sort((a, b) => (a.expires_on! < b.expires_on! ? -1 : 1))
    .slice(0, 6);
  const model = (v: Vehicle) => [v.make, v.model, v.year ? `${v.year} р.` : null].filter(Boolean).join(" ") || "—";
  return (
    <section className="tile overflow-hidden">
      <div className="grid divide-zinc-100 sm:grid-cols-2 sm:divide-x">
        {truck && (
          <div className="p-4">
            <div className="mb-2 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-zinc-900 text-white"><Truck className="size-5" /></span>
              <div>
                <div className="text-xs text-zinc-500">Моя фура</div>
                <div className="text-lg leading-tight font-semibold">{truck.plate}{truck.alias && <span className="font-normal text-zinc-500"> · {truck.alias}</span>}</div>
              </div>
            </div>
            <dl className="text-sm">
              <Row k="Марка" v={model(truck)} />
              <Row k="Пробіг" v={km(truck.odometer_km)} />
              <Row k="До ТО" v={left == null ? "—" : <span className={left < 3000 ? "text-amber-600" : ""}>{km(left)}</span>} />
              {(truck.tank1_l || truck.tank2_l) && <Row k="Баки" v={[truck.tank1_l, truck.tank2_l].filter(Boolean).join(" + ") + " л"} />}
              {truck.adblue != null && <Row k="AdBlue" v={truck.adblue ? "є" : "немає"} />}
            </dl>
            {left != null && truck.next_service_km && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                <div className={`h-full rounded-full ${left < 3000 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.max(4, Math.min(100, (left / 60_000) * 100))}%` }} />
              </div>
            )}
          </div>
        )}
        {trailer && (
          <div className="border-t border-zinc-100 p-4 sm:border-t-0">
            <div className="mb-2 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-zinc-100 text-zinc-700"><Container className="size-5" /></span>
              <div>
                <div className="text-xs text-zinc-500">Мій причіп</div>
                <div className="text-lg leading-tight font-semibold">{trailer.plate}{trailer.alias && <span className="font-normal text-zinc-500"> · {trailer.alias}</span>}</div>
              </div>
            </div>
            <dl className="text-sm">
              <Row k="Марка" v={model(trailer)} />
              <Row k="Осі" v={trailer.axles ?? "—"} />
              <Row k="Зчіпка" v={trailer.coupling ? COUPLING[trailer.coupling] : "—"} />
            </dl>
          </div>
        )}
      </div>
      {docs.length > 0 && (
        <ul className="divide-y divide-zinc-100 border-t border-zinc-100 px-4 text-sm">
          {docs.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0">{doc.doc_type} <span className="text-xs text-zinc-500">· {doc.vehicle_id === trailer?.id ? "причіп" : "фура"} · до {formatDate(doc.expires_on)}</span></span>
              <ExpiryBadge date={doc.expires_on} today={d.today} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
