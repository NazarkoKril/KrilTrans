/** Розмова з ботом, як її бачить людина: для перевірки в програмі й прикладів. */

export type Call = { method: string; payload: Record<string, unknown>; id?: number };
export type ChatButton = { text: string; data?: string; url?: string };
export type ChatMsg = { id: number; mine: boolean; text: string; photo?: boolean; buttons?: ChatButton[][] };
export type Chat = { msgs: ChatMsg[]; menu: string[][] | null; askContact: string | null };

export const emptyChat = (): Chat => ({ msgs: [], menu: null, askContact: null });

type Markup = {
  inline_keyboard?: { text: string; callback_data?: string; url?: string }[][];
  keyboard?: { text: string; request_contact?: boolean }[][];
  remove_keyboard?: boolean;
};

/** Додати до розмов те, що бот надіслав (повідомлення, меню, правки). */
export function applyCalls(chats: Record<string, Chat>, calls: Call[]): Record<string, Chat> {
  const out = { ...chats };
  for (const c of calls) {
    const chatId = String(c.payload.chat_id ?? "");
    if (!chatId) continue;
    const chat = { ...(out[chatId] ?? emptyChat()) };
    chat.msgs = [...chat.msgs];
    const rm = c.payload.reply_markup as Markup | undefined;
    const inline = rm?.inline_keyboard?.map((r) => r.map((b) => ({ text: b.text, data: b.callback_data, url: b.url })));
    if (c.method === "sendMessage" || c.method === "sendPhoto") {
      chat.msgs.push({ id: c.id ?? chat.msgs.length + 1, mine: false, text: String(c.payload.text ?? c.payload.caption ?? ""), photo: c.method === "sendPhoto", buttons: inline?.length ? inline : undefined });
      if (rm?.keyboard) {
        const contact = rm.keyboard.flat().find((b) => b.request_contact);
        if (contact) chat.askContact = contact.text;
        else {
          chat.menu = rm.keyboard.map((r) => r.map((b) => b.text));
          chat.askContact = null;
        }
      }
      if (rm?.remove_keyboard) {
        chat.menu = null;
        chat.askContact = null;
      }
    } else if (c.method === "editMessageText" || c.method === "editMessageCaption") {
      chat.msgs = chat.msgs.map((m) => (m.id === c.payload.message_id ? { ...m, text: String(c.payload.text ?? c.payload.caption ?? m.text), buttons: inline?.length ? inline : undefined } : m));
    } else if (c.method === "editMessageReplyMarkup") {
      chat.msgs = chat.msgs.map((m) => (m.id === c.payload.message_id ? { ...m, buttons: inline?.length ? inline : undefined } : m));
    } else continue;
    out[chatId] = chat;
  }
  return out;
}

/** Що людина написала чи натиснула — у її розмову. */
export function addMine(chats: Record<string, Chat>, chatId: string, text: string, photo = false): Record<string, Chat> {
  const chat = out(chats, chatId);
  return { ...chats, [chatId]: { ...chat, msgs: [...chat.msgs, { id: -Date.now() - chat.msgs.length, mine: true, text, photo }] } };
}
const out = (chats: Record<string, Chat>, id: string) => chats[id] ?? emptyChat();
