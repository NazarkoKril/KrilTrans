import writeExcelFile from "write-excel-file/node";
import { NextResponse } from "next/server";
import { loadAll } from "@/lib/data";
import { requireAdmin } from "@/lib/session";
import { buildReport, REPORTS, type ReportId } from "@/lib/reports";

export const dynamic = "force-dynamic";

/** Будь-який звіт у вигляді Excel-файлу: кожна таблиця — окремий аркуш. */
export async function GET(req: Request, ctx: RouteContext<"/export/[report]">) {
  await requireAdmin();
  const { report } = await ctx.params;
  if (!(report in REPORTS)) return new NextResponse("Невідомий звіт", { status: 404 });
  const url = new URL(req.url);
  const r = buildReport(report as ReportId, await loadAll(), { month: url.searchParams.get("month") ?? undefined });
  const bold = { fontWeight: "bold" as const };
  const sheets = r.sheets.map((s) => ({
    sheet: s.name.slice(0, 31),
    columns: s.columns.map((c) => ({ width: c.width ?? 14 })),
    data: [
      s.columns.map((c) => ({ value: c.header, ...bold })),
      ...s.rows.map((row) => row.map((v, i) => (v === null ? null : { value: v, ...(s.columns[i]?.money && typeof v === "number" ? { format: "#,##0.00" } : {}) }))),
      ...(s.total ? [s.total.map((v, i) => (v === null ? null : { value: v, ...bold, ...(s.columns[i]?.money && typeof v === "number" ? { format: "#,##0.00" } : {}) }))] : []),
    ],
  }));
  const buffer = await writeExcelFile(sheets as never).toBuffer();
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${r.file}.xlsx"`,
    },
  });
}
