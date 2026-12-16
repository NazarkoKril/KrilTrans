"use client";

import { Camera, Send } from "lucide-react";
import { useState, useTransition } from "react";
import { simulateBot } from "@/lib/bot/actions";
import { addMine, applyCalls, emptyChat, type Chat } from "@/lib/bot/transcript";

/** Одна розмова з ботом у вигляді телефона. Без onAction — лише показ (приклад). */
export function ChatView({ title, chat, onAction, busy }: { title: string; chat: Chat; onAction?: (a: { text?: string; data?: string; messageId?: number; photo?: boolean; contact?: boolean }) => void; busy?: boolean }) {
  const [text, setText] = useState("");
  const live = Boolean(onAction);
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-[#e7ebf0] dark:bg-zinc-900">
      <div className="flex items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold dark:bg-zinc-950">
        <span className="grid size-8 place-items-center rounded-full bg-sky-500 text-xs text-white">KT</span>
        <span className="min-w-0 truncate">KrilTrans бот <span className="font-normal text-zinc-500">· {title}</span></span>
      </div>
      <div className="flex max-h-[30rem] min-h-48 flex-col gap-2 overflow-y-auto p-3" ref={(el) => { if (el) el.scrollTop = el.scrollHeight; }}>
        {chat.msgs.length === 0 && <p className="m-auto text-xs text-zinc-500">Повідомлень ще немає</p>}
        {chat.msgs.map((m) => (
          <div key={m.id} className={`max-w-[85%] ${m.mine ? "self-end" : "self-start"}`}>
            <div className={`rounded-2xl px-3 py-2 text-sm leading-snug shadow-sm ${m.mine ? "rounded-br-md bg-[#d9fdd3] text-zinc-900" : "rounded-bl-md bg-white text-zinc-900"}`}>
              {m.photo && <div className="mb-1.5 grid h-20 w-36 place-items-center rounded-lg bg-zinc-200 text-zinc-500"><Camera className="size-5" /></div>}
              <div className="whitespace-pre-wrap break-words [&_b]:font-semibold" dangerouslySetInnerHTML={{ __html: m.text || (m.photo ? "" : "…") }} />
            </div>
            {m.buttons && (
              <div className="mt-1 grid gap-1">
                {m.buttons.map((row, i) => (
                  <div key={i} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
                    {row.map((b) =>
                      b.url ? (
                        <a key={b.text} href={b.url} target="_blank" className="truncate rounded-lg bg-white/80 px-2 py-1.5 text-center text-xs font-medium text-sky-700 shadow-sm">{b.text} ↗</a>
                      ) : (
                        <button key={b.text} type="button" disabled={!live || busy} onClick={() => onAction?.({ data: b.data, messageId: m.id })} className="truncate rounded-lg bg-white/80 px-2 py-1.5 text-xs font-medium text-sky-700 shadow-sm enabled:hover:bg-white disabled:cursor-default">
                          {b.text}
                        </button>
                      ),
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {(chat.menu || chat.askContact) && (
        <div className="grid gap-1 border-t border-zinc-200 bg-zinc-100 p-1.5 dark:bg-zinc-950">
          {chat.askContact ? (
            <button type="button" disabled={!live || busy} onClick={() => onAction?.({ contact: true })} className="rounded-lg bg-white px-2 py-2 text-xs font-medium shadow-sm">{chat.askContact}</button>
          ) : (
            chat.menu!.map((row, i) => (
              <div key={i} className="grid gap-1" style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}>
                {row.map((t) => (
                  <button key={t} type="button" disabled={!live || busy} onClick={() => onAction?.({ text: t })} className="truncate rounded-lg bg-white px-2 py-2 text-xs font-medium shadow-sm enabled:hover:bg-zinc-50">{t}</button>
                ))}
              </div>
            ))
          )}
        </div>
      )}
      {live && (
        <form
          className="flex items-center gap-1.5 border-t border-zinc-200 bg-white p-2 dark:bg-zinc-950"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            onAction?.({ text: text.trim() });
            setText("");
          }}
        >
          <button type="button" title="Надіслати фото" disabled={busy} onClick={() => { onAction?.({ photo: true, text: text.trim() || undefined }); setText(""); }} className="grid size-9 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-zinc-100"><Camera className="size-5" /></button>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Повідомлення" className="field min-w-0 flex-1 py-2" />
          <button disabled={busy} className="grid size-9 shrink-0 place-items-center rounded-full bg-sky-500 text-white disabled:opacity-50"><Send className="size-4" /></button>
        </form>
      )}
    </div>
  );
}

/** Перевірка бота без Telegram: два телефони, водій і адмін. Усе, що робить бот, видно одразу. */
export function BotSimulator({ drivers, admin }: { drivers: { chat: string; name: string; phone: string | null; linked: boolean }[]; admin: { chat: string; name: string } }) {
  const [chats, setChats] = useState<Record<string, Chat>>({});
  const [driverChat, setDriverChat] = useState(drivers[0]?.chat ?? "");
  const [busy, start] = useTransition();
  const driver = drivers.find((d) => d.chat === driverChat);

  const act = (chat: string, name: string, phone: string | null) => (a: { text?: string; data?: string; messageId?: number; photo?: boolean; contact?: boolean }) => {
    start(async () => {
      // Натискання кнопки під повідомленням у Telegram не стає повідомленням — показуємо лише текст і фото.
      if (!a.data) setChats((cur) => addMine(cur, chat, a.contact ? `📱 ${phone ?? ""}` : a.text ?? "", Boolean(a.photo)));
      const calls = await simulateBot({ chat, name, text: a.text, data: a.data, messageId: a.messageId, photo: a.photo, contact: a.contact ? phone ?? "" : undefined });
      setChats((cur) => applyCalls(cur, calls));
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-zinc-500">Водій:</span>
        <select value={driverChat} onChange={(e) => setDriverChat(e.target.value)} className="field w-auto py-1.5">
          {drivers.map((d) => <option key={d.chat} value={d.chat}>{d.name}{d.linked ? "" : " (ще не входив)"}</option>)}
        </select>
        <button type="button" onClick={() => setChats({})} className="btn-ghost py-1.5 text-xs">Очистити розмови</button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <ChatView title={driver?.name ?? "Водій"} chat={chats[driverChat] ?? emptyChat()} busy={busy} onAction={act(driverChat, driver?.name ?? "Водій", driver?.phone ?? null)} />
        <ChatView title={`${admin.name} (адмін)`} chat={chats[admin.chat] ?? emptyChat()} busy={busy} onAction={act(admin.chat, admin.name, null)} />
      </div>
      <p className="text-xs text-zinc-500">Почніть з <b>/start</b> у кожному телефоні. Кнопка з камерою надсилає тестове фото.</p>
    </div>
  );
}
