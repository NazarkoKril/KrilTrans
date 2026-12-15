import { NextResponse } from "next/server";
import { demoFile, getStore, supabaseConfigured, createSupabaseServerClient } from "@/lib/store";

/** Відкрити файл документа: перевіряємо вхід і перенаправляємо на тимчасове посилання (10 хв). */
export async function GET(_req: Request, ctx: RouteContext<"/files/[...path]">) {
  if (!supabaseConfigured()) {
    const { path } = await ctx.params;
    const file = demoFile(path.map(decodeURIComponent).join("/"));
    if (!file) return new NextResponse("Файл не знайдено (у демо файли живуть до перезапуску)", { status: 404 });
    return new NextResponse(Buffer.from(file.bytes), { headers: { "content-type": file.type, "cache-control": "private, max-age=600" } });
  }
  const { data } = await (await createSupabaseServerClient()).auth.getUser();
  if (!data.user) return new NextResponse("Потрібно увійти", { status: 401 });
  const { path } = await ctx.params;
  const url = await (await getStore()).fileUrl(path.map(decodeURIComponent).join("/"));
  if (!url) return new NextResponse("Файл не знайдено", { status: 404 });
  return NextResponse.redirect(url);
}
