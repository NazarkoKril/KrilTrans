import { NextResponse } from "next/server";
import { loadAll } from "@/lib/data";
import { requireAdmin } from "@/lib/session";
import { buildReport, REPORTS, type ReportId } from "@/lib/reports";
import { fromHistory, remember } from "@/lib/saved-tables";
import { xlsxResponse } from "@/lib/xlsx";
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
  return xlsxResponse(r);
}
