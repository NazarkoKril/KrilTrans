import { NextResponse } from "next/server";
import { getStore, supabaseConfigured, createSupabaseServerClient } from "@/lib/store";

/** Відкрити файл документа: перевіряємо вхід і перенаправляємо на тимчасове посилання (10 хв). */
export async function GET(_req: Request, ctx: RouteContext<"/files/[...path]">) {
  if (!supabaseConfigured()) return new NextResponse("Файли недоступні в демо-режимі", { status: 404 });
  const { data } = await (await createSupabaseServerClient()).auth.getUser();
  if (!data.user) return new NextResponse("Потрібно увійти", { status: 401 });
  const { path } = await ctx.params;
  const url = await (await getStore()).fileUrl(path.map(decodeURIComponent).join("/"));
  if (!url) return new NextResponse("Файл не знайдено", { status: 404 });
  return NextResponse.redirect(url);
}
