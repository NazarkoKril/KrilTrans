import "server-only";
import writeExcelFile from "write-excel-file/node";
import type { CellValue, Report } from "./reports";

/** Звіт як Excel-файл для завантаження: кожна таблиця — окремий аркуш. */
export async function xlsxResponse(r: Report): Promise<Response> {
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
  return new Response(new Uint8Array(buffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${r.file}.xlsx"`,
    },
  });
}
