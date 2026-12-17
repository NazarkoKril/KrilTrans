import { NextResponse } from "next/server";
import { freetrackConfigured, freetrackLogin } from "@/lib/integrations/freetrack";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Тимчасово: дізнатися, звідки сайт FreeTrack бере координати.
 * Показує лише адреси запитів і НАЗВИ полів — без значень, координат і особистих даних.
 */
export async function GET() {
  if (!freetrackConfigured()) return NextResponse.json({ ok: false, error: "Немає FREETRACK_LOGIN / FREETRACK_PASSWORD у Vercel" });
  try {
    const s = await freetrackLogin();
    const home = await s.get("/");
    const html = await home.text();
    const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]).filter((u) => u.includes("freetrack") || u.startsWith("/"));
    const inline = [...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
    let code = inline;
    for (const u of scripts.slice(0, 12)) code += "\n" + (await (await s.get(u)).text());
    const paths = new Set<string>();
    for (const m of code.matchAll(/["'`](\/(?:api|ajax|map|monitor|objects?|units?|devices?|tracks?|positions?|online|data|vehicles?|cars?|get)[\w\-/.]*)["'`]/gi)) paths.add(m[1]);
    for (const m of code.matchAll(/https:\/\/gps\.freetrack\.ua(\/[\w\-/.]+)/g)) paths.add(m[1]);
    const shape = (v: unknown, d = 0): unknown =>
      d > 3 ? typeof v : Array.isArray(v) ? [v.length, v.length ? shape(v[0], d + 1) : null] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [k, shape(x, d + 1)])) : typeof v;
    const probes: Record<string, unknown> = {};
    for (const p of [...paths].filter((p) => !/\.(js|css|png|svg|jpg|woff2?)$/.test(p)).slice(0, 25)) {
      try {
        const r = await s.get(p, { headers: { accept: "application/json", "x-requested-with": "XMLHttpRequest" } });
        const t = await r.text();
        probes[p] = r.headers.get("content-type")?.includes("json") ? { status: r.status, shape: shape(JSON.parse(t)) } : { status: r.status, type: r.headers.get("content-type"), size: t.length };
      } catch (e) {
        probes[p] = String(e);
      }
    }
    return NextResponse.json({
      ok: true,
      landed: home.url,
      title: html.match(/<title>([^<]*)/)?.[1],
      links: [...new Set([...html.matchAll(/href="https:\/\/gps\.freetrack\.ua(\/[^"#?]*)/g)].map((m) => m[1]))].slice(0, 60),
      scripts,
      paths: [...paths],
      probes,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e instanceof Error ? e.message : e) });
  }
}
