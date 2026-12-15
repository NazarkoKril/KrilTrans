import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { loadAll } from "@/lib/data";
import { requireAdmin } from "@/lib/session";
import { formatDate } from "@/lib/domain";
import { buildReport, REPORTS, type CellValue, type ReportId } from "@/lib/reports";

export const dynamic = "force-dynamic";

const fmt = (v: CellValue, money?: boolean) =>
  v === null ? "" : typeof v === "number" ? v.toLocaleString("uk-UA", { maximumFractionDigits: money ? 2 : 2, minimumFractionDigits: money ? 2 : 0 }) : v;

/** Версія звіту для друку: «Зберегти як PDF» у вікні друку дає PDF. */
export default async function PrintPage({ params, searchParams }: PageProps<"/print/[report]">) {
  const { report } = await params;
  if (!(report in REPORTS)) notFound();
  const sp = await searchParams;
  await requireAdmin();
  const d = await loadAll();
  const r = buildReport(report as ReportId, d, { month: typeof sp.month === "string" ? sp.month : undefined });
  return (
    <div className="mx-auto max-w-5xl bg-white p-6 text-[13px] text-black print:p-0">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="text-xs text-zinc-500">KrilTrans · сформовано {formatDate(d.today)}</div>
          <h1 className="text-2xl font-semibold">{r.title}</h1>
        </div>
        <PrintButton />
      </div>
      {r.sheets.map((s) => (
        <section key={s.name} className="mb-8 break-inside-avoid-page">
          <h2 className="mb-2 text-base font-semibold">{s.name}</h2>
          {s.rows.length === 0 ? (
            <p className="text-zinc-500">Немає даних</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {s.columns.map((c) => (
                    <th key={c.header} className={`border-b-2 border-black px-1.5 py-1 text-left text-xs font-semibold ${c.money ? "text-right" : ""}`}>{c.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.rows.map((row, i) => (
                  <tr key={i} className="border-b border-zinc-200">
                    {row.map((v, j) => (
                      <td key={j} className={`px-1.5 py-1 ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{fmt(v, s.columns[j]?.money)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              {s.total && (
                <tfoot>
                  <tr className="border-t-2 border-black font-semibold">
                    {s.total.map((v, j) => (
                      <td key={j} className={`px-1.5 py-1 ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{fmt(v, s.columns[j]?.money)}</td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </section>
      ))}
    </div>
  );
}
