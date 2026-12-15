import "server-only";
import { readSheet } from "read-excel-file/node";
import { parseAct, type Cell } from "./act";
import { importAct } from "./act-import";
import { aiConfigured, extractFromMail, type MailForAi } from "./ai";
import { autoReady, inboxStatus, planSplit, type SplitRow, toInboxItems } from "./inbox";
import type { Store } from "./store";
import type { InboxItem, InboxMail } from "./types";

export interface MailPayload {
  messageId: string;
  from?: string | null;
  subject?: string | null;
  date?: string | null;
  body?: string | null;
  attachments?: { fileName: string; mimeType?: string | null; contentBase64: string }[];
}

export type MailResult = { status: "skipped"; reason: string } | { status: InboxMail["status"]; mail: InboxMail };

async function isAct(bytes: Uint8Array) {
  try {
    const act = parseAct((await readSheet(Buffer.from(bytes))) as Cell[][]);
    return Boolean(act.plate && act.lines.length > 0);
  } catch {
    return false;
  }
}

/** Записує готові рядки як витрати машин. Повертає рядки з проставленими expense_id. */
export async function bookItems(store: Store, mail: Pick<InboxMail, "id" | "supplier">, items: InboxItem[], only?: number) {
  const vehicles = await store.all("vehicles");
  const out = [...items];
  for (let i = 0; i < out.length; i++) {
    if (only !== undefined && i !== only) continue;
    const item = out[i];
    if (!autoReady(item)) continue;
    const vehicle = vehicles.find((v) => v.id === item.vehicle_id);
    if (!vehicle) continue;
    const expense = await store.insert("expenses", {
      direction_id: vehicle.direction_id,
      vehicle_id: vehicle.id,
      driver_id: null,
      category: item.category,
      amount: item.amount!,
      currency: item.currency,
      spent_on: item.spent_on!,
      description: [mail.supplier, item.description].filter(Boolean).join(": "),
      deduct_from_driver: false,
      source: "email",
      inbox_id: mail.id,
      supplier: mail.supplier,
    });
    out[i] = { ...item, expense_id: expense.id };
  }
  return out;
}

/**
 * Обробляє один лист: акти розносить по фурах без ШІ, а чеки й таблиці
 * читає ШІ. Витрати з номером машини записуються одразу, решта чекає у «Вхідних».
 */
export async function processMail(store: Store, payload: MailPayload): Promise<MailResult> {
  const existing = await store.all("inbox");
  if (existing.some((m) => m.source_ref === payload.messageId)) return { status: "skipped", reason: "Цей лист уже оброблено" };

  const files: InboxMail["files"] = [];
  const actIds: string[] = [];
  const forAi: MailForAi["files"] = [];
  for (const a of payload.attachments ?? []) {
    const bytes = Uint8Array.from(Buffer.from(a.contentBase64, "base64"));
    const mime = a.mimeType || "application/octet-stream";
    if (a.fileName.toLowerCase().endsWith(".xlsx") && (await isAct(bytes))) {
      const r = await importAct(store, { name: a.fileName, bytes }, { source: "email", sourceRef: `${payload.messageId}:${a.fileName}`, subject: payload.subject });
      if (r.status !== "skipped") actIds.push(r.act.id);
      files.push({ name: a.fileName, path: r.status === "skipped" ? null : r.act.file_path });
      continue;
    }
    let path: string | null = null;
    try {
      const safe = a.fileName.replace(/[^\w.\-]+/g, "_");
      path = await store.uploadFile(`inbox/${crypto.randomUUID()}-${safe}`, new File([Buffer.from(bytes)], a.fileName, { type: mime }));
    } catch {
      /* файл не збережено, але лист обробимо */
    }
    files.push({ name: a.fileName, path });
    forAi.push({ name: a.fileName, mime, bytes });
  }

  let kind: InboxMail["kind"] = actIds.length ? "act" : "unknown";
  let supplier: string | null = null;
  let summary: string | null = actIds.length ? `Акт(и) від замовника: ${actIds.length}` : null;
  let items: InboxItem[] = [];
  let total: number | null = null;
  let note: string | null = null;

  const needsAi = forAi.length > 0 || (!payload.attachments?.length && Boolean(payload.body?.trim()));
  if (needsAi) {
    if (!aiConfigured()) {
      note = "ШІ не підключено: вкажіть машину й суму вручну";
    } else {
      try {
        const vehicles = await store.all("vehicles");
        const doc = await extractFromMail(
          { from: payload.from ?? null, subject: payload.subject ?? null, body: payload.body ?? null, files: forAi },
          vehicles.map((v) => v.plate),
        );
        kind = actIds.length && doc.kind === "other" ? "act" : doc.kind;
        supplier = doc.supplier;
        total = doc.total;
        summary = [summary, doc.summary].filter(Boolean).join(" · ");
        items = toInboxItems(doc.items, vehicles);
      } catch (e) {
        note = `ШІ не зміг прочитати лист: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
  }

  const mail = await store.insert("inbox", {
    source_ref: payload.messageId,
    from_addr: payload.from ?? null,
    subject: payload.subject ?? null,
    received_at: payload.date && !Number.isNaN(Date.parse(payload.date)) ? new Date(payload.date).toISOString() : new Date().toISOString(),
    kind,
    supplier,
    summary,
    total,
    status: "review",
    items: [],
    files,
    act_ids: actIds,
    note,
  });
  const booked = await bookItems(store, mail, items);
  const status = inboxStatus({ kind, items: booked, act_ids: actIds, note });
  await store.update("inbox", mail.id, { items: booked, status });
  return { status, mail: { ...mail, items: booked, status } };
}

/**
 * Зберігає розподіл рахунку: для кожної позиції — машина, сума, категорія.
 * Записане раніше переноситься (витрата оновлюється), зняте з машини — прибирається.
 * Повертає описи переносів для історії змін.
 */
export async function applySplit(store: Store, mail: InboxMail, rows: SplitRow[], fallbackDate: string) {
  const vehicles = await store.all("vehicles");
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  const items = [...mail.items];
  const moves: { from: string | null; to: string | null; text: string }[] = [];
  for (const step of planSplit(items, rows)) {
    const item = items[step.index];
    const row = rows[step.index];
    if (step.op === "keep") continue;
    if (step.op === "remove") {
      await store.remove("expenses", item.expense_id!);
      moves.push({ from: item.vehicle_id, to: null, text: `${item.description}: знято з машини` });
      items[step.index] = { ...item, vehicle_id: null, expense_id: null, amount: row.amount ?? item.amount, category: row.category, description: row.description };
      continue;
    }
    const vehicle = byId.get(row.vehicle_id!);
    if (!vehicle) continue;
    const next: InboxItem = {
      ...item,
      vehicle_id: vehicle.id,
      amount: row.amount,
      category: row.category,
      description: row.description,
      spent_on: item.spent_on ?? fallbackDate,
    };
    const fields = {
      direction_id: vehicle.direction_id,
      vehicle_id: vehicle.id,
      category: next.category,
      amount: next.amount!,
      description: [mail.supplier, next.description].filter(Boolean).join(": "),
    };
    if (step.op === "update") {
      await store.update("expenses", item.expense_id!, fields);
      if (step.moved) moves.push({ from: item.vehicle_id, to: vehicle.id, text: next.description });
      items[step.index] = next;
    } else {
      const expense = await store.insert("expenses", {
        ...fields,
        driver_id: null,
        currency: next.currency,
        spent_on: next.spent_on!,
        deduct_from_driver: false,
        source: "email",
        inbox_id: mail.id,
      });
      items[step.index] = { ...next, expense_id: expense.id };
    }
  }
  const status = items.length > 0 && items.every((i) => i.expense_id) ? "done" : "review";
  await store.update("inbox", mail.id, { items, status });
  return { items, moves };
}
