import { PendingButton } from "@/components/pending-button";
import Link from "next/link";
import { DocList } from "@/components/doc-list";
import { DocumentForm } from "@/components/forms";
import { ExportLinks } from "@/components/print-button";
import { Card, Disclosure, PageHeader } from "@/components/ui";
import { loadAll } from "@/lib/data";
import { expiryState, inDirection, matches, vehicleName } from "@/lib/domain";

/** Усі документи машин і водіїв в одному місці, з пошуком за номером авто чи прізвищем. */
export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const attention = sp.filter === "attention";
  const d = await loadAll();

  const vehicleIds = new Set(inDirection(d.allVehicles, d.direction).map((v) => v.id));
  const driverIds = new Set(
    (d.direction === "all" ? d.drivers : d.drivers.filter((x) => x.direction_id === d.direction)).map((x) => x.id),
  );

  const owner = (doc: (typeof d.documents)[number]) =>
    doc.vehicle_id
      ? { label: vehicleName(d.vehicleById.get(doc.vehicle_id)), href: `/fleet/${doc.vehicle_id}?tab=documents` }
      : { label: d.driverById.get(doc.driver_id!)?.full_name ?? "?", href: `/drivers/${doc.driver_id}` };

  const docs = d.documents
    .filter((doc) => !doc.archived_at)
    .filter((doc) => (doc.vehicle_id ? vehicleIds.has(doc.vehicle_id) : driverIds.has(doc.driver_id!)))
    .filter((doc) => !attention || ["expired", "week", "soon"].includes(expiryState(doc.expires_on, d.today)))
    .filter((doc) => {
      const o = doc.vehicle_id ? d.vehicleById.get(doc.vehicle_id) : null;
      return matches([owner(doc).label, o?.alias, doc.doc_type, doc.number], q);
    });

  const vehicleDocs = docs.filter((doc) => doc.vehicle_id);
  const driverDocs = docs.filter((doc) => doc.driver_id);

  return (
    <>
      <PageHeader title="Документи" subtitle="Нагадування приходять за 14 і за 7 днів до кінця терміну" action={<ExportLinks report="documents" />} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder="Номер авто (3031), прізвище, тип…" className="field max-w-sm" autoFocus={!q} />
        {attention && <input type="hidden" name="filter" value="attention" />}
        <PendingButton className="btn-ghost">Знайти</PendingButton>
        <Link href={attention ? "/documents" : "/documents?filter=attention"} className={attention ? "btn" : "btn-ghost"}>
          Лише ті, що закінчуються
        </Link>
      </form>

      <div className="mb-5">
        <Disclosure label="＋ Додати документ">
          <DocumentForm vehicles={d.allVehicles} drivers={d.drivers} back="/documents" />
        </Disclosure>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={`Фури і причепи (${vehicleDocs.length})`}>
          <DocList docs={vehicleDocs} today={d.today} ownerLabel={owner} back="/documents" />
        </Card>
        <Card title={`Водії (${driverDocs.length})`}>
          <DocList docs={driverDocs} today={d.today} ownerLabel={owner} back="/documents" />
        </Card>
      </div>
    </>
  );
}
