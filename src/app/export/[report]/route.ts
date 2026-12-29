import writeExcelFile from "write-excel-file/node";
import { NextResponse } from "next/server";
import { loadAll } from "@/lib/data";
import { requireAdmin } from "@/lib/session";
import { buildReport, REPORTS, type CellValue, type ReportId } from "@/lib/reports";
import { fromHistory, remember } from "@/lib/saved-tables";
import { buildTable } from "@/lib/tables";

export const dynamic = "force-dynamic";

/** Будь-який звіт у вигляді Excel-файлу: кожна таблиця — окремий аркуш. */
export async function GET(req: Request, ctx: RouteContext<"/export/[report]">) {
  await requireAdmin();
  const { report } = await ctx.params;
  if (report !== "table" && !(report in REPORTS)) return new NextResponse("Невідомий звіт", { status: 404 });
  const url = new URL(req.url);
  const old = report === "table" ? await fromHistory(url.searchParams.get("from")) : null;
  if (url.searchParams.has("from") && !old) return new NextResponse("Цього запису вже немає в історії", { status: 404 });
  const d = await loadAll();
  const made = report === "table" && !old ? buildTable(d, url.searchParams) : null;
  if (made) await remember(made, "Excel");
  const r = old?.snapshot ?? made?.report ?? buildReport(report as ReportId, d, { month: url.searchParams.get("month") ?? undefined });
  const bold = { fontWeight: "bold" as const };
  const head = { ...bold, backgroundColor: "#E4E4E7", wrap: true, alignVertical: "center" as const };
  const line = { ...bold, backgroundColor: "#F4F4F5" };
  const number = (c: { money?: boolean; plain?: boolean } | undefined, v: CellValue) => (typeof v !== "number" || c?.plain ? {} : { format: c?.money ? "#,##0.00" : "#,##0.##" });
  const sheets = r.sheets.map((s) => ({
    sheet: s.name.slice(0, 31),
    stickyRowsCount: 1,
    columns: s.columns.map((c) => ({ width: c.width ?? 14 })),
    data: [
      s.columns.map((c) => ({ value: c.header, ...head })),
      ...s.rows.map((row, n) => {
        const style = s.strong?.includes(n) ? line : {};
        return row.map((v, i) => (v === null ? (s.strong?.includes(n) ? { value: "", ...line } : null) : { value: v, ...style, ...number(s.columns[i], v) }));
      }),
      ...(s.total ? [s.total.map((v, i) => (v === null ? null : { value: v, ...line, ...number(s.columns[i], v) }))] : []),
    ],
  }));
  for (const s of r.sign ?? []) sheets[0].data.push([], [{ value: `${s}: ____________________     Дата: ______________` }]);
  const buffer = await writeExcelFile(sheets as never).toBuffer();
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${r.file}.xlsx"`,
    },
  });
}
