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
    const inline = [...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
    // Код самого FreeTrack (а не бібліотек): усі /build/assets/*.js зі сторінки, рекурсивно через імпорти.
    const assets = new Set([...html.matchAll(/\/build\/assets\/[\w.\-]+\.js/g)].map((m) => m[0]));
    let code = inline;
    const seen = new Set<string>();
    for (let round = 0; round < 3; round++) {
      for (const u of [...assets].filter((u) => !seen.has(u)).slice(0, 80)) {
        seen.add(u);
        const t = await (await s.get(u)).text();
        code += "\n" + t;
        for (const m of t.matchAll(/["'`(./]*([\w.\-]+\.js)["'`)]/g)) if (/-[\w]{6,}\.js$/.test(m[1])) assets.add(`/build/assets/${m[1]}`);
      }
    }
    const paths = new Set<string>();
    for (const m of code.matchAll(/["'`](\/[a-z][\w\-]*(?:\/[\w\-{}$]+)*)["'`]/gi)) if (!/^\/(build|js-libs|vendor|img|images|css|fonts?)\b/.test(m[1])) paths.add(m[1]);
    for (const m of code.matchAll(/https:\/\/gps\.freetrack\.ua(\/[\w\-/.]+)/g)) paths.add(m[1]);
    const shape = (v: unknown, d = 0): unknown =>
      d > 3 ? typeof v : Array.isArray(v) ? [v.length, v.length ? shape(v[0], d + 1) : null] : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).slice(0, 40).map(([k, x]) => [k, shape(x, d + 1)])) : typeof v;
    const probes: Record<string, unknown> = {};
    for (const p of [...paths].filter((p) => !/\.(js|css|png|svg|jpg|woff2?)$/.test(p)).filter((p) => !/logout|delete|remove|destroy|send|sms|command|save|update|store|create|edit|block|reset|pay/i.test(p))
      .filter((p) => /device|object|unit|position|online|monitor|data|track|car|vehicle|last|state|list/i.test(p)).slice(0, 30)) {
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
      scripts: [...seen],
      paths: [...paths].sort(),
      pageData: (() => {
        const out: Record<string, unknown> = {};
        for (const m of html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)) {
          for (const j of m[1].matchAll(/([\w.$]+)\s*[=:(]\s*(\{[\s\S]{200,}?\})\s*[;)\n]/g)) {
            try {
              out[j[1]] = shape(JSON.parse(j[2]));
            } catch {
              /* не JSON */
            }
          }
        }
        return out;
      })(),
      latContexts: [...html.matchAll(/"(lat|lng|lon|latitude|longitude|speed|coords?)"\s*:/gi)].slice(0, 6).map((m) => html.slice(Math.max(0, m.index! - 200), m.index! + 120).replace(/\d/g, "#")),
      apiNames: [...new Set([...code.matchAll(/api_name["'`]?\s*[:=]\s*["'`]?(\w+)/g)].map((m) => m[1]))],
      apiTypes: [...new Set([...code.matchAll(/api_type["'`]?\s*[:=]\s*["'`]?(\w+)/g)].map((m) => m[1]))],
      contexts: [...code.matchAll(/backend-dispatcher|api_type|WEBSOCKET_SERVER_LINK|getDevices|lastPosition|online_data|deviceList/g)].slice(0, 25).map((m) => code.slice(Math.max(0, m.index! - 350), m.index! + 350)),
      snippets: [...code.matchAll(/(?:url\s*:|fetch\(|\.(?:get|post)\()\s*[`'"][^`'"]{2,80}[`'"]/g)].map((m) => m[0]).slice(0, 120),
      probes,
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e instanceof Error ? e.message : e) });
  }
}
