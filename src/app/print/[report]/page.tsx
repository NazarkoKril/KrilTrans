import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { BackLink } from "@/components/back-button";
import { PrintSheet } from "@/components/print-sheet";
import { loadAll } from "@/lib/data";
import { requireAdmin } from "@/lib/session";
import { formatDate } from "@/lib/domain";
import { buildReport, REPORTS, type CellValue, type ReportId } from "@/lib/reports";
import { fromHistory } from "@/lib/saved-tables";
import { stamp } from "@/lib/table-config";
import { buildTable } from "@/lib/tables";

export const dynamic = "force-dynamic";

const fmt = (v: CellValue, money?: boolean) =>
  v === null ? "" : typeof v === "number" ? v.toLocaleString("uk-UA", { maximumFractionDigits: money ? 2 : 2, minimumFractionDigits: money ? 2 : 0 }) : v;

/** Назва сторінки стає назвою PDF-файлу. */
export async function generateMetadata({ params, searchParams }: PageProps<"/print/[report]">) {
  const [{ report }, sp] = await Promise.all([params, searchParams]);
  const name = typeof sp.name === "string" && sp.name.trim() ? sp.name.trim().slice(0, 80) : report in REPORTS ? REPORTS[report as ReportId] : "Таблиця";
  return { title: typeof sp.month === "string" ? `${name} ${sp.month}` : name };
}

/** Версія звіту для друку: «Зберегти як PDF» у вікні друку дає PDF. */
export default async function PrintPage({ params, searchParams }: PageProps<"/print/[report]">) {
  const { report } = await params;
  if (report !== "table" && !(report in REPORTS)) notFound();
  const sp = await searchParams;
  await requireAdmin();
  const d = await loadAll();
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of [v].flat()) if (x !== undefined) q.append(k, x);
  const old = report === "table" ? await fromHistory(q.get("from")) : null;
  if (q.has("from") && !old) notFound();
  const made = report === "table" && !old ? buildTable(d, q) : null;
  const r = old?.snapshot ?? made?.report ?? buildReport(report as ReportId, d, { month: q.get("month") ?? undefined });
  const wide = r.sheets.some((s) => s.columns.length > 6);
  return (
    <PrintSheet wide={wide} className="max-w-6xl">
      <BackLink href={made ? `/report?${q}` : "/report"} className="mb-5">{old ? "До таблиць" : "Змінити таблицю"}</BackLink>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs text-zinc-500 print:hidden">KrilTrans · {old ? `з історії, зроблено ${stamp(old.created_at)}` : `сформовано ${formatDate(d.today)}`}</div>
          <h1 className="text-2xl font-semibold">{r.title}</h1>
        </div>
        <PrintButton query={made ? q.toString() : undefined} />
      </div>
      {r.sheets.map((s) => (
        <section key={s.name} className="mb-8 overflow-x-auto print:overflow-visible">
          {r.sheets.length > 1 && <h2 className="mb-2 text-base font-semibold">{s.name}</h2>}
          {s.rows.length === 0 ? (
            <p className="text-zinc-500">Немає даних</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  {s.columns.map((c) => (
                    <th key={c.header} className={`border-b-2 border-black px-1.5 py-1 text-xs font-semibold ${c.money || c.plain || s.rows.some((r) => typeof r[s.columns.indexOf(c)] === "number") ? "text-right" : "text-left"}`}>{c.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.rows.map((row, i) => (
                  <tr key={i} className={`border-b border-zinc-200 ${s.strong?.includes(i) ? "bg-zinc-100 font-semibold" : ""}`}>
                    {row.map((v, j) => (
                      <td key={j} className={`px-1.5 py-1 ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{s.columns[j]?.plain ? v : fmt(v, s.columns[j]?.money)}</td>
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
      {r.sign && (
        <div className="mt-12 grid break-inside-avoid gap-x-10 gap-y-10 sm:grid-cols-2 print:grid-cols-2">
          {r.sign.map((x) => (
            <div key={x} className="flex items-end gap-2">
              <span className="font-medium">{x}</span>
              <span className="flex-1 border-b border-black" />
              <span className="text-zinc-500">дата</span>
              <span className="w-24 border-b border-black" />
            </div>
          ))}
        </div>
      )}
    </PrintSheet>
  );
}
