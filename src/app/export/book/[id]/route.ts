import { loadAll } from "@/lib/data";
import { bookOptions } from "@/lib/book-options";
import { bookReport } from "@/lib/service-book";
import { requireAdmin } from "@/lib/session";
import { xlsxResponse } from "@/lib/xlsx";

export const dynamic = "force-dynamic";

/** Технічна книжка машини в Excel. */
export async function GET(req: Request, ctx: RouteContext<"/export/book/[id]">) {
  await requireAdmin();
  const { id } = await ctx.params;
  const d = await loadAll();
  const v = d.vehicleById.get(id);
  if (!v) return new Response("Такої машини немає", { status: 404 });
  return xlsxResponse(bookReport(v, d, bookOptions(new URL(req.url).searchParams)));
}
