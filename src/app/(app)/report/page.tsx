import { BackLink } from "@/components/back-button";
import { TableBuilder } from "@/components/table-builder";
import { PageHeader } from "@/components/ui";
import { loadAll } from "@/lib/data";
import { requireAdmin } from "@/lib/session";
import { savedItems } from "@/lib/saved-tables";
import { configFromQuery } from "@/lib/table-config";
import { monthParam, presetsFor, tableSets } from "@/lib/tables";

export const dynamic = "force-dynamic";

const BACK: Record<string, [string, string]> = {
  owners: ["/profile#owners", "Чиї фури"],
  money: ["/expenses", "Гроші"],
  expenses: ["/expenses", "Гроші"],
  debts: ["/expenses", "Гроші"],
  documents: ["/documents", "Документи"],
  drivers: ["/drivers", "Водії"],
};

/** Конструктор таблиць: що показати, які стовпці, у якому порядку. Далі — Excel або PDF. */
export default async function ReportPage({ searchParams }: PageProps<"/report">) {
  await requireAdmin();
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v].flat()) if (x !== undefined) q.append(k, x);
  const d = await loadAll();
  const month = monthParam(q.get("month"), d.today);
  const presets = presetsFor(d);
  const initial = configFromQuery(q, presets);
  const library = await savedItems();
  const [href, label] = BACK[initial.preset] ?? ["/fleet", "Автопарк"];
  return (
    <>
      <BackLink href={href}>{label}</BackLink>
      <PageHeader title="Таблиця" subtitle="Виберіть, що показати, складіть стовпці як вам зручно і заберіть в Excel або PDF" />
      <TableBuilder sets={tableSets(d, month)} presets={presets} initial={initial} month={month} org={d.me.org} library={library} main={d.me.role === "admin" && d.me.main} />
    </>
  );
}
