import "server-only";
import { sandboxStore } from "../store";
import { runInBot, type BotCall } from "./context";
import { handleUpdate } from "./handler";
import { addMine, applyCalls, emptyChat, type Chat } from "./transcript";

export const ADMIN_CHAT = "100001";
export const DRIVER_CHAT = "200002";

/** Крок прикладу: хто, і що він зробив. */
type Step = { chat: string; name: string; text?: string; press?: string; photo?: boolean; contact?: string };

export interface Example {
  id: string;
  title: string;
  /** Розмови, які показати поруч: [chat id, підпис]. */
  panes: [string, string][];
  chats: Record<string, Chat>;
}

let seq = 0;

/** Прогнати сценарій на окремій копії демо-даних і повернути розмови, як їх бачать люди. */
async function play(steps: Step[]): Promise<Record<string, Chat>> {
  const store = sandboxStore();
  let chats: Record<string, Chat> = {};
  for (const s of steps) {
    const outbox: BotCall[] = [];
    const from = { id: Number(s.chat), first_name: s.name };
    const chat = { id: Number(s.chat) };
    const mid = 500000 + ++seq;
    let update;
    if (s.press) {
      const msgs = (chats[s.chat] ?? emptyChat()).msgs;
      // «*» — перша кнопка останнього повідомлення з кнопками (наприклад, водій з екіпажу)
      const hit = s.press === "*"
        ? [...msgs].reverse().filter((m) => m.buttons).map((m) => ({ m, b: m.buttons!.flat().find((b) => b.data !== "x")! }))[0]
        : [...msgs].reverse().flatMap((m) => (m.buttons ?? []).flat().filter((b) => b.text === s.press).map((b) => ({ b, m })))[0];
      if (!hit?.b.data) throw new Error(`Кнопку «${s.press}» не знайдено`);
      update = { callback_query: { id: `cb${mid}`, from, data: hit.b.data, message: { message_id: hit.m.id, chat, text: hit.m.text } } };
    } else {
      chats = addMine(chats, s.chat, s.contact ? `📱 ${s.contact}` : s.text ?? "", Boolean(s.photo));
      update = {
        message: {
          message_id: mid, chat, from,
          ...(s.text != null ? (s.photo ? { caption: s.text } : { text: s.text }) : {}),
          ...(s.photo ? { photo: [{ file_id: `ex-${mid}`, width: 800 }] } : {}),
          ...(s.contact ? { contact: { phone_number: s.contact, user_id: from.id } } : {}),
        },
      };
    }
    await runInBot({ actor: null, outbox, store }, () => handleUpdate(update));
    chats = applyCalls(chats, outbox);
  }
  return chats;
}

const D = (text: string, extra: Partial<Step> = {}): Step => ({ chat: DRIVER_CHAT, name: "Водій", text, ...extra });
const Ad = (text: string, extra: Partial<Step> = {}): Step => ({ chat: ADMIN_CHAT, name: "Назар", text, ...extra });
const press = (chat: string, label: string): Step => ({ chat, name: "", press: label });

/** Приклади розмов з ботом на демо-даних (для перегляду без справжнього бота). */
export async function buildExamples(newDriver: { phone: string; odometer: number | null } | null): Promise<Example[]> {
  const both: [string, string][] = [[DRIVER_CHAT, "Водій"], [ADMIN_CHAT, "Адмін (Назар)"]];
  const list: Omit<Example, "chats">[] = [];
  const out: Example[] = [];
  const add = async (id: string, title: string, panes: [string, string][], steps: Step[]) => {
    try {
      out.push({ id, title, panes, chats: await play(steps) });
    } catch (e) {
      console.error("bot example", id, e);
    }
  };
  void list;
  await add("paid", "Водій заплатив → адмін затверджує", both, [
    D("/start"), D("💸 Я заплатив"), D("600 мийка"), D("", { photo: true }), press(DRIVER_CHAT, "✓ Надіслати"),
    press(ADMIN_CHAT, "Фірма · до зарплати"),
  ]);
  await add("service", "Адмін: сервіс одним рядком", [[ADMIN_CHAT, "Адмін (Назар)"]], [
    Ad("🔧 Сервіс"), Ad("автономка 3031 4500"), press(ADMIN_CHAT, "✓ Записати"),
    Ad("➖ З водія −"), Ad("ремонт дзеркала 3031 2400"), press(ADMIN_CHAT, "*"), press(ADMIN_CHAT, "✓ Записати"),
  ]);
  await add("problem", "Проблема в дорозі → вирішено", both, [
    D("⚠️ Проблема"), press(DRIVER_CHAT, "Причіп"), D("Пробило колесо, стою на трасі М06"), press(DRIVER_CHAT, "Без фото"), press(DRIVER_CHAT, "Стою"),
    press(ADMIN_CHAT, "✓ Проблема вирішена"), Ad("Замінили запаскою"),
  ]);
  await add("km", "Км на зарплату зі скріном", both, [
    D("🛣 Мої км"), D("7840"), D("1.12–15.12"), D("", { photo: true }), press(DRIVER_CHAT, "Готівка"), press(DRIVER_CHAT, "✓ Надіслати"),
    press(ADMIN_CHAT, "✓ Затвердити"),
  ]);
  await add("balance", "Водій дивиться свій рахунок і машину", [[DRIVER_CHAT, "Водій"]], [D("💰 Мій рахунок"), D("🚛 Моя машина")]);
  if (newDriver) {
    await add("new", "Новий водій: перший вхід", [["300003", "Новий водій"]], [
      { chat: "300003", name: "Водій", text: "/start" }, { chat: "300003", name: "Водій", contact: newDriver.phone },
      press("300003", "Так"), press("300003", "✓ Все ок"), { chat: "300003", name: "Водій", text: String((newDriver.odometer ?? 600000) + 180) },
    ]);
  }
  return out;
}
