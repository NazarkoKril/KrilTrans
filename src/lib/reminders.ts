import { formatDate, remindersDue, type ReminderStage } from "./domain";
import type { DocumentRecord, Driver, Vehicle } from "./types";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const STAGE_TITLE: Record<ReminderStage, string> = {
  14: "⏳ Закінчуються за 14 днів",
  7: "⚠️ Закінчуються за 7 днів",
  0: "🔴 Прострочені",
};

/** Готує одне повідомлення-зведення з усіма документами, про які треба нагадати сьогодні. */
export function buildReminderMessage(
  documents: DocumentRecord[],
  sent: { document_id: string; stage: number }[],
  vehicles: Vehicle[],
  drivers: Driver[],
  today: string,
  appUrl?: string,
) {
  const due = remindersDue(documents, sent, today);
  if (due.length === 0) return { due, text: null };
  const vById = new Map(vehicles.map((v) => [v.id, v]));
  const dById = new Map(drivers.map((d) => [d.id, d]));

  const sections = ([0, 7, 14] as ReminderStage[])
    .map((stage) => {
      const items = due.filter((r) => r.stage === stage);
      if (items.length === 0) return null;
      const lines = items
        .sort((a, b) => a.daysLeft - b.daysLeft)
        .map(({ document: doc }) => {
          const owner = doc.vehicle_id ? vById.get(doc.vehicle_id)?.plate : dById.get(doc.driver_id!)?.full_name;
          return `• <b>${escape(owner ?? "?")}</b> — ${escape(doc.doc_type)}, до ${formatDate(doc.expires_on)}`;
        });
      return `<b>${STAGE_TITLE[stage]}</b>\n${lines.join("\n")}`;
    })
    .filter(Boolean);

  const link = appUrl ? `\n\n<a href="${appUrl}/documents?filter=attention">Відкрити в KrilTrans</a>` : "";
  return { due, text: `📄 <b>Документи KrilTrans</b>\n\n${sections.join("\n\n")}${link}` };
}
