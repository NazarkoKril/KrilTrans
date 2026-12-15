import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { readSheet } from "read-excel-file/node";
import { z } from "zod";

/** Модель задається змінною AI_MODEL; за замовчуванням Claude Haiku 5.5 (дешевий, для чеків вистачає). */
export const AI_MODEL = process.env.AI_MODEL || "claude-haiku-5-5";
export const aiConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

const CATEGORIES = ["fuel", "repair", "parts", "tires", "fines", "insurance", "salary", "tolls", "other"] as const;

export const Extracted = z.object({
  kind: z.enum(["receipt", "table", "other"]),
  supplier: z.string().nullable(),
  summary: z.string(),
  total: z.number().nullable(),
  items: z.array(
    z.object({
      plate: z.string().nullable(),
      description: z.string(),
      category: z.enum(CATEGORIES),
      amount: z.number().nullable(),
      currency: z.string(),
      date: z.string().nullable(),
    }),
  ),
});
export type ExtractedDoc = z.infer<typeof Extracted>;

export interface MailForAi {
  from: string | null;
  subject: string | null;
  body: string | null;
  files: { name: string; mime: string; bytes: Uint8Array }[];
}

const SYSTEM = `Ти читаєш листи для програми обліку автопарку вантажівок (фури БДФ і причепи) в Україні.
Твоє завдання — знайти в листі витрати на машини: чеки, рахунки, акти виконаних робіт СТО, накладні на запчастини, таблиці з витратами по кількох машинах. Пальне фірмі закриває Нова пошта, тож паливних чеків майже не буде.

Правила:
- Номер машини вказуй лише якщо він прямо є в документі, темі чи тексті листа (напр. «ВС 3031 НІ», «BC3031HI», «АА1576ТР»). Не вгадуй номер. Якщо номера немає — plate: null.
- Якщо номер є, а в списку машин автопарку він записаний трохи інакше (кирилиця/латиниця, пробіли) — пиши так, як у списку.
- Рахунок, чек, накладна (kind: "receipt"): КОЖНА позиція документа — окремий рядок items (запчастина, робота, послуга), бо різні позиції можуть іти на різні машини. Опис — назва позиції з кількістю, напр. «Фільтр паливний MANN WK 1060/5 ×2». Сума рядка — сума позиції з ПДВ (якщо ПДВ вказано лише загалом — додай його пропорційно до кожної позиції, щоб сума рядків дорівнювала «Разом до сплати»).
- Номер машини для рядка: якщо біля позиції вказано свій номер — його; інакше номер із шапки документа чи теми листа; інакше null.
- Таблиця на кілька машин (kind: "table", напр. звіт СТО чи шиномонтажу по кількох машинах) — по одному рядку на кожну машину: сума всіх її рядків, а в описі — що це (напр. «Шиномонтаж: 2 шини, баланс»). Дата — остання дата цієї машини в таблиці.
- total — «Разом до сплати» з документа (з ПДВ) або null.
- Категорія: fuel — пальне й AdBlue; repair — роботи СТО; parts — запчастини без робіт; tires — шини; fines — штрафи; tolls — дороги, платні збори; insurance — страховка; other — інше.
- amount — число в гривнях (або в іншій валюті, тоді вкажи currency: "EUR"), без пробілів; якщо суму не видно — null.
- date — дата документа у форматі YYYY-MM-DD; якщо немає — null.
- summary — одне коротке речення українською, що це за лист.
- Якщо лист не про витрати (реклама, листування, акт оренди з км і маршрутами) — kind: "other", items: [].`;

async function filePart(file: MailForAi["files"][number]): Promise<Anthropic.ContentBlockParam[]> {
  const name = file.name.toLowerCase();
  const b64 = () => Buffer.from(file.bytes).toString("base64");
  if (file.mime === "application/pdf" || name.endsWith(".pdf")) {
    return [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64() }, title: file.name }];
  }
  const img = /\.(png|jpe?g|webp|gif)$/.exec(name)?.[1];
  if (file.mime.startsWith("image/") || img) {
    const ext = img === "jpg" ? "jpeg" : img;
    const media = (file.mime.startsWith("image/") ? file.mime : `image/${ext}`) as "image/png" | "image/jpeg" | "image/webp" | "image/gif";
    return [{ type: "image", source: { type: "base64", media_type: media, data: b64() } }];
  }
  if (name.endsWith(".xlsx")) {
    const rows = (await readSheet(Buffer.from(file.bytes))) as unknown[][];
    const csv = rows
      .slice(0, 3000)
      .map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? ""))).join("\t"))
      .join("\n");
    return [{ type: "text", text: `Таблиця з файлу «${file.name}» (стовпці через табуляцію):\n${csv}` }];
  }
  if (name.endsWith(".csv") || name.endsWith(".txt") || file.mime.startsWith("text/")) {
    return [{ type: "text", text: `Файл «${file.name}»:\n${Buffer.from(file.bytes).toString("utf8").slice(0, 200_000)}` }];
  }
  return [{ type: "text", text: `Вкладення «${file.name}» (${file.mime}) прочитати не можна.` }];
}

/** Читає лист і вкладення, повертає знайдені витрати по машинах. */
export async function extractFromMail(mail: MailForAi, plates: string[]): Promise<ExtractedDoc> {
  const client = new Anthropic();
  const content: Anthropic.ContentBlockParam[] = [];
  for (const f of mail.files) content.push(...(await filePart(f)));
  content.push({
    type: "text",
    text: [
      `Машини автопарку: ${plates.join(", ")}`,
      `Від: ${mail.from ?? "—"}`,
      `Тема: ${mail.subject ?? "—"}`,
      `Текст листа:\n${(mail.body ?? "").slice(0, 20_000) || "—"}`,
    ].join("\n"),
  });

  const response = await client.messages.parse({
    model: AI_MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    messages: [{ role: "user", content }],
    output_config: { format: zodOutputFormat(Extracted) },
  });
  if (response.stop_reason === "refusal") throw new Error("ШІ відмовився читати цей лист");
  if (response.stop_reason === "max_tokens") throw new Error("Лист завеликий для ШІ");
  if (!response.parsed_output) throw new Error("ШІ не повернув результат");
  return response.parsed_output;
}
