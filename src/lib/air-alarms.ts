/**
 * Повітряні тривоги на карті: межі областей/районів/громад беремо з відкритого набору
 * darmat1/ukraine-geo-data (той самий, що використовує FreeTrack), а самі тривоги — з FreeTrack.
 */
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from "geojson";

const CDN = "https://cdn.jsdelivr.net/gh/darmat1/ukraine-geo-data@main/geodata";

export const ALARM_TYPES: Record<string, { color: string; stroke?: string; label: string; yellow?: { color: string; stroke: string } }> = {
  NUCLEAR: { color: "#FEDE7D", label: "Радіаційна загроза" },
  CHEMICAL: { color: "#D08EDF", label: "Хімічна загроза" },
  ROKET: { color: "#FFD1D1", stroke: "#E99", label: "Ракетна загроза" },
  AIR: { color: "#DC9388", stroke: "#D26A5E", label: "Повітряна тривога", yellow: { color: "#FFE699", stroke: "#E6C964" } },
  ARTILLERY: { color: "#FFB957", label: "Загроза артобстрілу" },
  URBAN_FIGHTS: { color: "#F79663", label: "Вуличні бої" },
  BPLA: { color: "#FFDAB3", stroke: "#F0B27A", label: "Загроза БПЛА" },
  INFO: { color: "#AFD9FB", label: "Інформаційна тривога" },
};
const SEVERITY = Object.keys(ALARM_TYPES);

export type Alarm = { oblast: string; raion: string | null; hromada: string | null; alerts: { type: string; level: string }[] };
export type AlarmArea = { key: string; name: string; feature: Feature<Polygon | MultiPolygon>; alerts: { type: string; level: string }[] };

const TR: [string, string][] = [["є", "ye"], ["ї", "yi"], ["і", "i"], ["ґ", "g"], ["ю", "yu"], ["я", "ya"], ["щ", "shch"], ["ч", "ch"], ["ш", "sh"], ["х", "kh"], ["ц", "ts"], ["ж", "zh"], ["ь", ""], ["'", ""], ["ʼ", ""], ["а", "a"], ["б", "b"], ["в", "v"], ["г", "h"], ["д", "d"], ["е", "e"], ["з", "z"], ["и", "y"], ["й", "y"], ["к", "k"], ["л", "l"], ["м", "m"], ["н", "n"], ["о", "o"], ["п", "p"], ["р", "r"], ["с", "s"], ["т", "t"], ["у", "u"], ["ф", "f"], ["ы", "y"], ["э", "e"], ["ё", "yo"]];

export function slug(s: string) {
  let t = s.toLowerCase().replace(/['’ʼ]/g, "");
  for (const [a, b] of TR) t = t.split(a).join(b);
  return t.replace(/[^a-z0-9]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "");
}

const files = new Map<string, Promise<FeatureCollection>>();
function load(path: string) {
  if (!files.has(path)) {
    const p = fetch(`${CDN}/${path}.geojson`).then((r) => {
      if (!r.ok) throw new Error(path);
      return r.json() as Promise<FeatureCollection>;
    });
    p.catch(() => files.delete(path));
    files.set(path, p);
  }
  return files.get(path)!;
}

function find(fc: FeatureCollection, name: string) {
  const want = slug(name);
  return fc.features.find((f) => {
    const p = (f.properties ?? {}) as Record<string, string>;
    return [p.name, p["name:en"], p["name:uk"]].some((n) => n && slug(n) === want);
  });
}

/** Знайти межі для кожної тривоги (найдрібніший рівень, який вказав FreeTrack). */
export async function resolveAlarms(alarms: Alarm[]): Promise<AlarmArea[]> {
  const out = await Promise.allSettled(
    alarms.map(async (a) => {
      const alerts = a.alerts.filter((x) => ALARM_TYPES[x.type]).sort((x, y) => SEVERITY.indexOf(x.type) - SEVERITY.indexOf(y.type) || (x.level === "Red" ? -1 : 1));
      if (!alerts.length) return null;
      const parts: string[] = [];
      let feature: Feature<Geometry> | undefined;
      for (const level of [a.oblast, a.raion, a.hromada].filter(Boolean) as string[]) {
        const fc = await load(parts.length ? parts.join(".") : "Ukraine");
        feature = find(fc, level);
        if (!feature) return null;
        parts.push(slug(String((feature.properties as Record<string, string>).name)));
      }
      if (!feature || !/Polygon/.test(feature.geometry.type)) return null;
      return { key: parts.join("/"), name: [a.hromada, a.raion, a.oblast].filter(Boolean)[0]!, feature: feature as Feature<Polygon | MultiPolygon>, alerts } satisfies AlarmArea;
    }),
  );
  return out.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value] : []));
}

export function alarmStyle(area: AlarmArea) {
  const a = area.alerts[0];
  const t = ALARM_TYPES[a.type];
  const c = a.level === "Yellow" && t.yellow ? t.yellow : { color: t.color, stroke: t.stroke ?? t.color };
  return { color: c.stroke, fillColor: c.color, weight: 0.8, opacity: 1, fillOpacity: 0.55, interactive: false };
}

function inRing(lng: number, lat: number, ring: number[][]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Чи точка всередині області тривоги. */
export function inArea(lat: number, lng: number, area: AlarmArea) {
  const g = area.feature.geometry;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  return polys.some((poly) => inRing(lng, lat, poly[0]) && !poly.slice(1).some((hole) => inRing(lng, lat, hole)));
}
