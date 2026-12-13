import "server-only";
import { readSheet } from "read-excel-file/node";
import { actKm, checkAct, normalizePlate, parseAct, type Cell, type ParsedAct } from "./act";
import { rateOn } from "./domain";
import type { Store } from "./store";
import type { Act } from "./types";

export interface ActFile {
  name: string;
  bytes: Uint8Array;
}

export interface ImportMeta {
  source: Act["source"];
  /** Ідентифікатор листа: той самий лист удруге не завантажиться. */
  sourceRef?: string | null;
  subject?: string | null;
}

export type ImportResult =
  | { status: "skipped"; reason: string }
  | { status: Act["status"]; act: Act };

const EMPTY: ParsedAct = {
  plate: null, car: null, customer: null, contract: null, contract_date: null,
  period_from: null, period_to: null, lines: [], total_qty: null, total: null,
};

async function readRows(file: ActFile): Promise<Cell[][] | string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".xlsx")) {
    try {
      return (await readSheet(Buffer.from(file.bytes))) as Cell[][];
    } catch {
      return "Файл Excel не вдалося прочитати";
    }
  }
  if (lower.endsWith(".xls")) return "Старий формат .xls ще не читається. Збережіть акт як .xlsx";
  if (lower.endsWith(".pdf")) return "PDF-акти ще не читаються. Поки надсилайте Excel";
  return `Невідомий формат файлу: ${file.name}`;
}

/**
 * Завантажує акт: читає файл, знаходить фуру за номером, перевіряє суми й ставку.
 * Якщо все гаразд, одразу зараховує дохід. Інакше акт чекає на перевірку.
 */
export async function importAct(store: Store, file: ActFile, meta: ImportMeta): Promise<ImportResult> {
  const existing = await store.all("acts");
  if (meta.sourceRef && existing.some((a) => a.source_ref === meta.sourceRef)) {
    return { status: "skipped", reason: "Цей лист уже оброблено" };
  }

  const rows = await readRows(file);
  const parsed = typeof rows === "string" ? EMPTY : parseAct(rows);
  const [vehicles, rates] = await Promise.all([store.all("vehicles"), store.all("km_rates")]);
  const vehicle = parsed.plate
    ? vehicles.find((v) => v.kind === "truck" && normalizePlate(v.plate) === normalizePlate(parsed.plate!))
    : undefined;
  const duplicate = existing.some(
    (a) =>
      a.status !== "rejected" &&
      a.plate && parsed.plate && normalizePlate(a.plate) === normalizePlate(parsed.plate) &&
      a.period_from === parsed.period_from && a.period_to === parsed.period_to && Number(a.total) === parsed.total,
  );
  const short = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : "?");
  const overlaps = duplicate || !parsed.period_from || !parsed.period_to
    ? []
    : existing
        .filter(
          (a) =>
            a.status !== "rejected" && a.period_from && a.period_to &&
            ((vehicle && a.vehicle_id === vehicle.id) ||
              (a.plate && parsed.plate && normalizePlate(a.plate) === normalizePlate(parsed.plate))) &&
            a.period_from <= parsed.period_to! && a.period_to >= parsed.period_from!,
        )
        .map((a) => `${short(a.period_from)}–${short(a.period_to)}`);
  const rate =
    vehicle && parsed.period_to ? rateOn(rates, vehicle.direction_id, vehicle.id, parsed.period_to)?.rate_per_km ?? null : null;

  const issues = typeof rows === "string" ? [rows] : checkAct(parsed, { vehicleFound: Boolean(vehicle), rate, duplicate, overlaps });

  let filePath: string | null = null;
  try {
    const safe = file.name.replace(/[^\w.\-]+/g, "_");
    filePath = await store.uploadFile(`acts/${crypto.randomUUID()}-${safe}`, new File([Buffer.from(file.bytes)], file.name));
  } catch {
    issues.push("Файл акту не вдалося зберегти");
  }

  const act = await store.insert("acts", {
    direction_id: vehicle?.direction_id ?? null,
    vehicle_id: vehicle?.id ?? null,
    plate: parsed.plate,
    car: parsed.car,
    customer: parsed.customer,
    contract: parsed.contract,
    period_from: parsed.period_from,
    period_to: parsed.period_to,
    km: actKm(parsed),
    total: parsed.total,
    status: issues.length ? "review" : "ok",
    issues,
    source: meta.source,
    source_ref: meta.sourceRef ?? null,
    email_subject: meta.subject ?? null,
    file_name: file.name,
    file_path: filePath,
    received_at: new Date().toISOString(),
  });
  for (const l of parsed.lines) {
    await store.insert("act_lines", {
      act_id: act.id, n: l.n, route: l.route, qty: l.qty, price: l.price, amount: l.amount,
      kind: l.kind, date_from: l.date_from, date_to: l.date_to,
    });
  }
  if (act.status === "ok") await creditAct(store, act);
  return { status: act.status, act };
}

/**
 * Зараховує акт як дохід фури (один раз). Якщо акт захоплює два місяці,
 * дохід ділиться за датами рядків, щоб місячний фінзвіт був точним.
 */
export async function creditAct(store: Store, act: Act) {
  if (!act.vehicle_id || !act.direction_id || !act.period_to) return;
  const income = await store.all("income");
  if (income.some((i) => i.act_id === act.id)) return;
  const lines = (await store.all("act_lines")).filter((l) => l.act_id === act.id);
  const note = [act.contract && `договір ${act.contract}`, act.customer].filter(Boolean).join(" · ") || null;

  const groups = new Map<string, typeof lines>();
  for (const l of lines) {
    const month = (l.date_to ?? act.period_to).slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), l]);
  }
  if (groups.size <= 1) {
    await store.insert("income", {
      direction_id: act.direction_id, vehicle_id: act.vehicle_id,
      period_from: act.period_from ?? act.period_to, period_to: act.period_to,
      km: Number(act.km), amount: act.total === null ? null : Number(act.total),
      source: "act", note, act_id: act.id,
    });
    return;
  }
  for (const part of groups.values()) {
    const dates = part.flatMap((l) => [l.date_from, l.date_to]).filter((x): x is string => Boolean(x)).sort();
    const round = (n: number) => Math.round(n * 100) / 100;
    await store.insert("income", {
      direction_id: act.direction_id, vehicle_id: act.vehicle_id,
      period_from: dates[0], period_to: dates[dates.length - 1],
      km: round(part.filter((l) => l.kind === "km").reduce((s, l) => s + Number(l.qty), 0)),
      amount: round(part.reduce((s, l) => s + Number(l.amount), 0)),
      source: "act", note, act_id: act.id,
    });
  }
}
