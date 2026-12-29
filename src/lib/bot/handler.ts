import "server-only";
import * as A from "../actions";
import { getRole } from "../session";
import { activeDriver, addDays, crewOf, daysBetween, formatDate, todayKyiv, vehicleName } from "../domain";
import { EXPENSE_CATEGORY, HANDOVER_CHECKS } from "../labels";
import { draftPayslip, payTerms, withDefaults } from "../payroll";
import { phoneKey, unitsOfDriver } from "../problems";
import { getStore, orgOf, type Store } from "../store";
import type { Driver, TgLink, Vehicle } from "../types";
import { BotDone, BotError, botContext, type BotActor } from "./context";
import { appUrl, buildNotice, notifyDriver } from "./notify";
import { guessCategory, parseAmountLine, parseDate, parseKm, parseLine, parsePeriod } from "./parse";
import { answerCallback, downloadFile, editMessage, esc, send, sendPhoto, tgCall, type Keyboard } from "./tg";

// ---------- вхідні оновлення Telegram (лише те, що нам потрібно) ----------

export interface TgUser { id: number; first_name?: string; last_name?: string; username?: string }
export interface TgMessage {
  message_id: number;
  chat: { id: number };
  from?: TgUser;
  text?: string;
  caption?: string;
  photo?: { file_id: string; width: number }[];
  document?: { file_id: string; file_name?: string; mime_type?: string };
  contact?: { phone_number: string; user_id?: number; first_name?: string; last_name?: string };
}
export interface TgUpdate {
  update_id?: number;
  message?: TgMessage;
  callback_query?: { id: string; from: TgUser; data?: string; message?: TgMessage };
}

// ---------- меню ----------

export const DRIVER_MENU = [
  ["💸 Я заплатив", "⚠️ Проблема"],
  ["📏 Пробіг", "🛣 Мої км"],
  ["💰 Мій рахунок", "🚛 Моя машина"],
  ["🌴 Відпустка", "🌐 Кабінет"],
];
export const ADMIN_MENU = [
  ["🔧 Сервіс", "🧾 Витрата"],
  ["➕ Водію +", "➖ З водія −"],
  ["✅ Погодження", "🔴 Проблеми"],
  ["🌐 Програма"],
];
const MENU_ACTIONS: Record<string, string> = {
  "💸 Я заплатив": "paid", "⚠️ Проблема": "problem", "📏 Пробіг": "odo", "🛣 Мої км": "km",
  "💰 Мій рахунок": "balance", "🚛 Моя машина": "truck", "🌴 Відпустка": "vacation", "🌐 Кабінет": "app",
  "🔧 Сервіс": "service", "🧾 Витрата": "expense", "➕ Водію +": "bonus", "➖ З водія −": "deduct",
  "✅ Погодження": "approvals", "🔴 Проблеми": "problems", "🌐 Програма": "app",
};
const CANCEL: Keyboard = [[{ text: "Скасувати", data: "x" }]];

// ---------- стан розмови ----------

type State = { flow: string; step: string; d: Record<string, unknown> };

async function getState(store: Store, chat: string): Promise<State | null> {
  const row = (await store.all("tg_sessions")).find((s) => s.id === chat);
  return (row?.state as State | null) ?? null;
}
async function setState(store: Store, chat: string, state: State | null) {
  const row = (await store.all("tg_sessions")).find((s) => s.id === chat);
  const now = new Date().toISOString();
  if (row) await store.update("tg_sessions", chat, { state, updated_at: now });
  else if (state) await store.insert("tg_sessions", { id: chat, state, updated_at: now });
}

// ---------- виконати дію програми від імені людини ----------

type RunResult = { ok: true } | { ok: false; error: string };

/**
 * Бот робить те саме, що кнопки в програмі: ті самі перевірки, ті самі записи,
 * та сама історія. Помилка дії повертається текстом для людини.
 */
async function run(action: (f: FormData) => Promise<unknown>, fields: Record<string, string | File | (string | File)[] | null | undefined>): Promise<RunResult> {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v == null) continue;
    for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  }
  try {
    await action(f);
    return { ok: true };
  } catch (e) {
    if (e instanceof BotDone) return { ok: true };
    if (e instanceof BotError) return { ok: false, error: e.message };
    throw e;
  }
}

async function fileFrom(id: unknown, name: string): Promise<File | null> {
  return typeof id === "string" ? downloadFile(id, name, "image/jpeg") : null;
}

const photoOf = (m: TgMessage) => m.photo?.length ? m.photo[m.photo.length - 1].file_id : m.document && /image|pdf/.test(m.document.mime_type ?? "") ? m.document.file_id : null;
const money = (n: number) => `${Math.round(n).toLocaleString("uk-UA")} ₴`;

// ---------- головне ----------

interface Ctx {
  store: Store;
  chat: string;
  link: TgLink | null;
  driver: Driver | null;
  vehicles: Vehicle[];
  today: string;
}

/** Обробити одне оновлення від Telegram. Ніколи не кидає помилку назовні. */
export async function handleUpdate(u: TgUpdate) {
  const msg = u.message ?? u.callback_query?.message;
  const from = u.message?.from ?? u.callback_query?.from;
  if (!msg || !from) return;
  const chat = String(msg.chat.id);
  try {
    const store = await getStore();
    const links = await store.all("tg_links");
    const drivers = await store.all("drivers");
    let link = links.find((l) => l.active && l.chat_id === chat) ?? null;
    let driver = link?.driver_id ? drivers.find((d) => d.id === link!.driver_id) ?? null : null;
    if (driver?.status === "inactive" && link) {
      await store.update("tg_links", link.id, { active: false });
      link = null;
      driver = null;
    }
    const vehicles = await store.all("vehicles");
    // Наш водій на фурі партнера: працює з карткою в кабінеті партнера.
    const active = driver ? activeDriver(drivers, vehicles, driver.id) : undefined;
    if (link && driver && active && active.id !== driver.id) {
      driver = active;
      link = { ...link, driver_id: active.id, org_id: orgOf(active) };
    }
    const ctx: Ctx = { store, chat, link, driver, vehicles, today: todayKyiv() };
    const bot = botContext();
    if (bot && link) {
      // Далі людина бачить лише свій кабінет: нашу фірму або свого партнера.
      bot.actor = actorOf(link);
      ctx.store = await getStore();
      ctx.vehicles = await ctx.store.all("vehicles");
    }

    if (!link) return await onStranger(ctx, u, from, drivers);
    if (u.callback_query) {
      await answerCallback(u.callback_query.id);
      return await onButton(ctx, u.callback_query.data ?? "", u.callback_query.message!);
    }
    return await onMessage(ctx, u.message!);
  } catch (e) {
    console.error("bot", e);
    await send(chat, "Щось пішло не так. Спробуйте ще раз або зробіть це в програмі.");
  }
}

function actorOf(l: TgLink): BotActor {
  const org = orgOf(l);
  return l.role === "driver" && l.driver_id ? { role: "driver", email: l.email, driverId: l.driver_id, name: l.name, org } : { role: "admin", email: l.email, name: l.name, org };
}

const menuOf = (c: Ctx) => (c.link?.role === "admin" ? ADMIN_MENU : DRIVER_MENU);

async function home(c: Ctx, text = "Що робимо?") {
  await setState(c.store, c.chat, null);
  await send(c.chat, text, { menu: menuOf(c) });
}

// ---------- незнайомі: прив'язка ----------

async function onStranger(c: Ctx, u: TgUpdate, from: TgUser, drivers: Driver[]) {
  const m = u.message;
  if (u.callback_query) return answerCallback(u.callback_query.id, "Спершу увійдіть: поділіться номером");
  const code = m?.text?.match(/^\/start\s+(\S+)/)?.[1] ?? m?.text?.trim().match(/^[A-Z0-9]{6,8}$/)?.[0];
  if (code) {
    const l = (await c.store.all("tg_links")).find((x) => x.code === code.toUpperCase() && x.active && !x.chat_id);
    if (l) {
      await c.store.update("tg_links", l.id, { chat_id: c.chat, tg_user_id: String(from.id), tg_username: from.username ?? null, code: null, linked_at: new Date().toISOString() });
      c.link = { ...l, chat_id: c.chat };
      return home(c, `Вітаю, ${esc(l.name)}! Ви адмін KrilTrans. Сюди приходитимуть витрати водіїв на затвердження, проблеми й нагадування.`);
    }
  }
  if (m?.contact) {
    if (m.contact.user_id && m.contact.user_id !== from.id) return send(c.chat, "Надішліть свій номер кнопкою нижче, не чужий.", { askContact: "📱 Поділитися номером" });
    const key = phoneKey(m.contact.phone_number);
    // Якщо номер записаний і в нас, і в партнера, водій — наш.
    const same = drivers.filter((x) => x.status !== "inactive" && phoneKey(x.phone) === key && !x.linked_driver_id);
    const d = same.find((x) => orgOf(x) === "main") ?? same[0];
    if (!d) {
      const name = [m.contact.first_name, m.contact.last_name].filter(Boolean).join(" ");
      const url = appUrl("/drivers");
      for (const chat of await (await import("./notify")).adminChats()) {
        await send(chat, `🙋 Новий водій хоче увійти в бот: <b>${esc(name || "без імені")}</b>, ${esc(m.contact.phone_number)}.\nДодайте його в програмі з цим номером, і він зможе увійти.`, url ? { buttons: [[{ text: "Водії", url }]] } : {});
      }
      return send(c.chat, "Не знайшов вас серед водіїв. Я передав адміну ваш номер: коли він вас додасть, натисніть /start ще раз.", { removeMenu: true });
    }
    const existing = (await c.store.all("tg_links")).find((l) => l.driver_id === d.id);
    const row = { role: "driver" as const, chat_id: c.chat, tg_user_id: String(from.id), tg_username: from.username ?? null, driver_id: d.id, name: d.full_name, email: d.email ?? null, active: true, code: null, linked_at: new Date().toISOString() };
    if (existing) await c.store.update("tg_links", existing.id, row);
    else await c.store.insert("tg_links", { ...row, created_at: new Date().toISOString() });
    await c.store.update("drivers", d.id, { telegram_chat_id: c.chat });
    c.link = { id: existing?.id ?? "", ...row, created_at: "", org_id: orgOf(d) };
    c.driver = d;
    const bot = botContext();
    if (bot) bot.actor = actorOf(c.link);
    c.store = await getStore();
    c.vehicles = await c.store.all("vehicles");
    if (!d.checked_in_at) return startCheckIn(c);
    return home(c, `Вітаю, ${esc(d.full_name.split(" ")[1] ?? d.full_name)}! Тепер витрати, проблеми й км можна надсилати тут.`);
  }
  return send(
    c.chat,
    "Вітаю! Це бот KrilTrans.\n\n<b>Водій:</b> натисніть «Поділитися номером» нижче, і я знайду вас серед водіїв.\n<b>Адмін:</b> надішліть код зі сторінки «Telegram» у програмі.",
    { askContact: "📱 Поділитися номером" },
  );
}

// ---------- текст і фото ----------

async function onMessage(c: Ctx, m: TgMessage) {
  const text = (m.text ?? "").trim();
  if (/^\/(start|menu|cancel)\b/.test(text) || /^скасувати$/i.test(text)) return home(c);
  const action = MENU_ACTIONS[text];
  if (action) return start(c, action);
  const st = await getState(c.store, c.chat);
  if (st) return step(c, st, { text, photo: photoOf(m), caption: m.caption ?? "" });
  // Адмін просто надіслав файл чи фото з підписом «що куди» — у «Вхідні».
  if (c.link?.role === "admin" && (m.document || m.photo)) return toInbox(c, m);
  return home(c, "Виберіть, що зробити, кнопкою внизу.");
}

async function toInbox(c: Ctx, m: TgMessage) {
  const id = m.document?.file_id ?? photoOf(m);
  const name = m.document?.file_name ?? "рахунок.jpg";
  const file = id ? await downloadFile(id, name, m.document?.mime_type ?? "image/jpeg") : null;
  if (!file) return send(c.chat, "Не вдалося завантажити файл. Спробуйте ще раз або через програму.");
  const r = await run(A.uploadToInbox, { files: file, split_note: m.caption ?? null, note: m.caption ?? null });
  return send(c.chat, r.ok ? `📥 Файл у «Вхідних»${m.caption ? ` з приміткою «${esc(m.caption)}»` : ""}. Розкладіть по машинах у програмі.` : `✕ ${esc(r.error)}`, r.ok && appUrl("/inbox") ? { buttons: [[{ text: "Відкрити «Вхідні»", url: appUrl("/inbox")! }]] } : {});
}

// ---------- старт дій з меню ----------

async function start(c: Ctx, action: string) {
  const s = (step: string, d: Record<string, unknown> = {}) => setState(c.store, c.chat, { flow: action, step, d });
  const admin = c.link?.role === "admin";
  const mine = c.driver ? unitsOfDriver(c.vehicles, c.driver.id) : null;
  if (action === "app") {
    const url = appUrl(admin ? "/" : "/me");
    return send(c.chat, url ? "Програма KrilTrans:" : "Адреса програми ще не налаштована (APP_URL).", url ? { buttons: [[{ text: admin ? "Відкрити програму" : "Відкрити кабінет", url }]] } : {});
  }
  if (!admin) {
    if (!c.driver) return home(c);
    if (["paid", "problem", "odo", "truck"].includes(action) && !mine?.truck) return send(c.chat, "За вами зараз немає фури. Вкажіть, на якій ви, і адмін підтвердить.", { buttons: SWITCH });
    switch (action) {
      case "paid":
        await s("amount");
        return send(c.chat, `💸 Сума і за що одним рядком.\nНаприклад: <b>600 мийка</b>\n\nФура: ${esc(vehicleName(mine!.truck))}`, { buttons: CANCEL });
      case "problem": {
        await s("scope");
        const row = [{ text: "Фура", data: "f:truck" }, ...(mine!.trailer ? [{ text: "Причіп", data: "f:trailer" }] : []), { text: "Не знаю", data: "f:set" }];
        return send(c.chat, "⚠️ Де проблема?", { buttons: [row, ...CANCEL] });
      }
      case "odo":
        await s("km");
        return send(c.chat, `📏 Впишіть пробіг з одометра цифрами.${mine!.truck!.odometer_km ? `\nОстанній: ${mine!.truck!.odometer_km.toLocaleString("uk-UA")} км` : ""}`, { buttons: CANCEL });
      case "km":
        await s("km");
        return send(c.chat, "🛣 Скільки км ви проїхали за період? Лише число, наприклад <b>7840</b>.", { buttons: CANCEL });
      case "balance":
        return balance(c);
      case "truck":
        return truckCard(c);
      case "vacation":
        await s("from");
        return send(c.chat, "🌴 З якого числа відпустка? Наприклад <b>28.12</b>", { buttons: CANCEL });
    }
    return home(c);
  }
  switch (action) {
    case "service":
    case "expense":
    case "bonus":
    case "deduct": {
      await s("line");
      const ex = { service: "автономка 3031 4500", expense: "фонарь 3031 Петренко 800", bonus: "мийка 3031 Петренко 600", deduct: "ремонт дзеркала 3031 Петренко 2400" }[action];
      const what = { service: "🔧 Сервіс на фуру", expense: "🧾 Витрата на фуру", bonus: "➕ Фірма винна водію", deduct: "➖ Водій винен фірмі" }[action];
      return send(c.chat, `${what}. Напишіть одним рядком: що, 4 цифри фури${action === "service" ? "" : ", прізвище водія"} і суму.\nНаприклад: <b>${ex}</b>\n\nМожна одразу надіслати фото чека з цим рядком у підписі.`, { buttons: CANCEL });
    }
    case "approvals":
      return approvals(c);
    case "problems":
      return problems(c);
  }
  return home(c);
}

// ---------- кроки ----------

type Input = { text: string; photo: string | null; caption: string; button?: string };

async function step(c: Ctx, st: State, i: Input) {
  const save = (next: string, patch: Record<string, unknown> = {}) => setState(c.store, c.chat, { ...st, step: next, d: { ...st.d, ...patch } });
  const d = st.d;
  const b = i.button;
  const mine = c.driver ? unitsOfDriver(c.vehicles, c.driver.id) : null;

  switch (`${st.flow}:${st.step}`) {
    // ----- водій заплатив -----
    case "paid:amount": {
      const p = parseAmountLine(i.text || i.caption);
      if (!p.amount) return send(c.chat, "Не бачу суми. Напишіть, наприклад: <b>600 мийка</b>", { buttons: CANCEL });
      const patch = { amount: p.amount, description: p.description || "без опису", photo: i.photo };
      if (i.photo) {
        await save("confirm", { ...patch, mode: "receipt" });
        return paidSummary(c, { ...d, ...patch, mode: "receipt" });
      }
      await save("receipt", patch);
      return send(c.chat, "📷 Надішліть фото чека.", { buttons: [[{ text: "Надішлю пізніше", data: "f:later" }, { text: "Чека не дали", data: "f:none" }], ...CANCEL] });
    }
    case "paid:receipt":
      if (i.photo) {
        await save("confirm", { photo: i.photo, mode: "receipt" });
        return paidSummary(c, { ...d, photo: i.photo, mode: "receipt" });
      }
      if (b === "later") {
        await save("confirm", { mode: "later" });
        return paidSummary(c, { ...d, mode: "later" });
      }
      if (b === "none") {
        await save("reason");
        return send(c.chat, "Чому немає чека? Виберіть або напишіть.", { buttons: [[{ text: "Не дали", data: "f:не дали" }, { text: "Загубив", data: "f:загубив" }, { text: "Готівка без чека", data: "f:готівка без чека" }], ...CANCEL] });
      }
      return send(c.chat, "Надішліть фото чека або натисніть кнопку.", { buttons: [[{ text: "Надішлю пізніше", data: "f:later" }, { text: "Чека не дали", data: "f:none" }], ...CANCEL] });
    case "paid:reason":
      await save("nophoto", { reason: b ?? i.text });
      return send(c.chat, "Сфотографуйте покупку, роботу чи місце, щоб було видно, за що заплатили.", { buttons: CANCEL });
    case "paid:nophoto":
      if (!i.photo) return send(c.chat, "Потрібне фото покупки, роботи чи місця.", { buttons: CANCEL });
      await save("confirm", { photo: i.photo, mode: "not_given" });
      return paidSummary(c, { ...d, photo: i.photo, mode: "not_given" });
    case "paid:confirm": {
      if (b !== "send" && b !== "own") return paidSummary(c, d);
      const r = await run(A.driverReportPayment, {
        amount: String(d.amount), description: String(d.description), vehicle_id: mine?.truck?.id, receipt_mode: String(d.mode),
        receipt: await fileFrom(d.photo, "chek.jpg"), no_receipt_reason: (d.reason as string) ?? null, payer: b === "own" ? "driver" : null,
      });
      return r.ok ? home(c, "✓ Надіслано. Чекає на затвердження адміна, відповідь прийде сюди.") : send(c.chat, `✕ ${esc(r.error)}`, { buttons: CANCEL });
    }

    // ----- проблема -----
    case "problem:scope":
      if (!b) return;
      await save("text", { scope: b });
      return send(c.chat, "Що сталося? Коротко текстом.", { buttons: CANCEL });
    case "problem:text":
      if (!i.text && !i.caption) return send(c.chat, "Напишіть коротко, що сталося.", { buttons: CANCEL });
      await save("photos", { text: i.text || i.caption, photos: i.photo ? [i.photo] : [] });
      return send(c.chat, "📷 Додайте фото (можна кілька) або натисніть «Без фото».", { buttons: [[{ text: i.photo ? "Далі" : "Без фото", data: "f:next" }], ...CANCEL] });
    case "problem:photos":
      if (i.photo) {
        const photos = [...((d.photos as string[]) ?? []), i.photo];
        await save("photos", { photos });
        return send(c.chat, `Фото додано (${photos.length}). Ще фото або «Далі».`, { buttons: [[{ text: "Далі", data: "f:next" }], ...CANCEL] });
      }
      await save("drive");
      return send(c.chat, "Можете їхати далі?", { buttons: [[{ text: "Їду далі", data: "f:yes" }, { text: "Стою", data: "f:no" }], ...CANCEL] });
    case "problem:drive": {
      if (b !== "yes" && b !== "no") return;
      const files = (await Promise.all(((d.photos as string[]) ?? []).map((p, k) => fileFrom(p, `foto-${k + 1}.jpg`)))).filter((x): x is File => Boolean(x));
      const r = await run(A.reportProblem, { scope: String(d.scope), text: String(d.text), photos: files, can_drive: b, source: d.check ? "check" : null });
      if (!r.ok) return send(c.chat, `✕ ${esc(r.error)}`);
      if (d.check) return checkInKm(c);
      return home(c, "✓ Проблему надіслано адмінам. Машина позначена червоним, поки її не вирішать.");
    }

    // ----- пробіг -----
    case "odo:km": {
      const km = parseKm(i.text);
      if (km == null) return send(c.chat, "Лише цифри, наприклад <b>615170</b>.", { buttons: CANCEL });
      const r = await run(A.driverOdometer, { vehicle_id: mine?.truck?.id, odometer_km: String(km) });
      return r.ok ? home(c, `✓ Пробіг ${km.toLocaleString("uk-UA")} км збережено.`) : send(c.chat, `✕ ${esc(r.error)}`, { buttons: CANCEL });
    }

    // ----- км на зарплату -----
    case "km:km": {
      const km = parseKm(i.text);
      if (!km) return send(c.chat, "Лише число, наприклад <b>7840</b>.", { buttons: CANCEL });
      await save("period", { km });
      return send(c.chat, "За який період? Виберіть або напишіть, наприклад <b>1.12–15.12</b>.", { buttons: [...periodButtons(c.today), ...CANCEL] });
    }
    case "km:period": {
      const p = b ? { from: b.split("_")[0], to: b.split("_")[1] } : parsePeriod(i.text, c.today);
      if (!p) return send(c.chat, "Не зрозумів період. Напишіть так: <b>1.12–15.12</b>", { buttons: [...periodButtons(c.today), ...CANCEL] });
      await save("shot", p);
      return send(c.chat, "📷 Надішліть скрін з програми, де видно ваші км.", { buttons: CANCEL });
    }
    case "km:shot": {
      if (!i.photo) return send(c.chat, "Потрібен скрін з програми.", { buttons: CANCEL });
      if (await npDriver(c)) {
        await save("np", { photo: i.photo });
        return send(c.chat, "Скільки Нова пошта виплатила вам сама за цей період? Напишіть суму в гривнях (0, якщо нічого).", { buttons: CANCEL });
      }
      await save("pay", { photo: i.photo });
      return askPay(c);
    }
    case "km:np": {
      const n = Number(i.text.replace(/\s/g, "").replace(",", "."));
      if (!i.text.trim() || !Number.isFinite(n) || n < 0) return send(c.chat, "Напишіть суму цифрами, напр. <b>18 400</b>.", { buttons: CANCEL });
      if (n === 0) {
        await save("pay", { np: 0 });
        return askPay(c);
      }
      await save("npshot", { np: n });
      return send(c.chat, "Надішліть скрін виплати від пошти, де видно цю суму.", { buttons: CANCEL });
    }
    case "km:npshot": {
      if (!i.photo) return send(c.chat, "Потрібен скрін виплати від пошти.", { buttons: CANCEL });
      await save("pay", { npPhoto: i.photo });
      return askPay(c);
    }
    case "km:pay":
      if (b === "cash") return kmSummary(c, { ...d, pay: "cash" }, save);
      if (b === "saved") return kmSummary(c, { ...d, pay: "card", card: c.driver?.card_number, holder: c.driver?.card_holder }, save);
      if (b === "card") {
        await save("card");
        return send(c.chat, "Номер карти, 16 цифр:", { buttons: CANCEL });
      }
      return;
    case "km:card": {
      const n = i.text.replace(/\D/g, "");
      if (n.length !== 16) return send(c.chat, "Потрібно 16 цифр номера карти.", { buttons: CANCEL });
      await save("holder", { card: n });
      return send(c.chat, "ПІБ власника карти:", { buttons: CANCEL });
    }
    case "km:holder":
      if (i.text.length < 3) return send(c.chat, "Напишіть ПІБ власника карти.", { buttons: CANCEL });
      return kmSummary(c, { ...d, pay: "card", holder: i.text }, save);
    case "km:confirm": {
      if (b !== "send") return;
      const r = await run(A.driverKmReport, {
        km: String(d.km), from: String(d.from), to: String(d.to), screenshot: await fileFrom(d.photo, "skrin.jpg"),
        pay_method: String(d.pay), card_number: (d.card as string) ?? null, card_holder: (d.holder as string) ?? null,
        ...(d.np != null ? { np_paid: String(d.np) } : {}),
        ...(d.npPhoto ? { np_screenshot: await fileFrom(d.npPhoto, "posta.jpg") } : {}),
      });
      return r.ok ? home(c, "✓ Км надіслано. Чекає на затвердження адміна.") : send(c.chat, `✕ ${esc(r.error)}`, { buttons: CANCEL });
    }

    // ----- відпустка -----
    case "vacation:from": {
      const from = parseDate(i.text, c.today);
      if (!from) return send(c.chat, "Напишіть дату так: <b>28.12</b>", { buttons: CANCEL });
      await save("to", { from });
      return send(c.chat, `З ${formatDate(from)}. По яке число?`, { buttons: CANCEL });
    }
    case "vacation:to": {
      const to = parseDate(i.text, String(d.from));
      if (!to) return send(c.chat, "Напишіть дату так: <b>5.01</b>", { buttons: CANCEL });
      await save("reason", { to });
      return send(c.chat, `${formatDate(String(d.from))} – ${formatDate(to)}, ${daysBetween(String(d.from), to) + 1} дн. Причина? Можна пропустити.`, { buttons: [[{ text: "Без причини", data: "f:skip" }], ...CANCEL] });
    }
    case "vacation:reason": {
      const r = await run(A.driverVacationRequest, { from: String(d.from), to: String(d.to), reason: b === "skip" ? null : i.text });
      return r.ok ? home(c, "✓ Запит надіслано. Відповідь адміна прийде сюди.") : send(c.chat, `✕ ${esc(r.error)}`, { buttons: CANCEL });
    }

    // ----- перший вхід: моя машина, огляд, пробіг -----
    case "checkin:truck":
      if (b === "yes") {
        await run(A.checkInTruck, { answer: "yes" });
        await save("check");
        return send(c.chat, `Перевірте машину:\n${Object.values(HANDOVER_CHECKS).map((x) => `• ${x}`).join("\n")}`, { buttons: [[{ text: "✓ Все ок", data: "f:ok" }, { text: "Є проблема", data: "f:problem" }]] });
      }
      if (b === "other") {
        await save("plate");
        return send(c.chat, "Напишіть 4 цифри номера фури, на якій ви зараз.");
      }
      return;
    case "checkin:plate": {
      const r = await run(A.checkInTruck, { answer: "other", plate: i.text });
      if (!r.ok) return send(c.chat, `✕ ${esc(r.error)}`);
      return home(c, c.driver?.checked_in_at ? "✓ Передав адміну. Коли він підтвердить, я напишу вам." : "✓ Передав адміну. Коли він підтвердить, натисніть /start, і закінчимо огляд.");
    }
    case "checkin:check":
      if (b === "ok") return checkInKm(c);
      if (b === "problem") {
        await setState(c.store, c.chat, { flow: "problem", step: "scope", d: { check: true } });
        return send(c.chat, "Де проблема?", { buttons: [[{ text: "Фура", data: "f:truck" }, ...(mine?.trailer ? [{ text: "Причіп", data: "f:trailer" }] : []), { text: "Не знаю", data: "f:set" }]] });
      }
      return;
    case "checkin:km": {
      const km = parseKm(i.text);
      if (km == null) return send(c.chat, "Лише цифри, наприклад <b>615170</b>.");
      const r = await run(A.checkInFinish, { odometer_km: String(km), ok: Object.keys(HANDOVER_CHECKS).join(",") });
      if (!r.ok) return send(c.chat, `✕ ${esc(r.error)}`);
      c.driver = (await c.store.all("drivers")).find((x) => x.id === c.driver!.id) ?? c.driver;
      c.vehicles = await c.store.all("vehicles");
      await truckCard(c);
      return home(c, "✓ Машину прийнято. Гарної дороги!");
    }

    // ----- адмін одним рядком -----
    case "service:line":
    case "expense:line":
    case "bonus:line":
    case "deduct:line":
      return adminLine(c, st, i, save);
    case "service:pick":
    case "expense:pick":
    case "bonus:pick":
    case "deduct:pick":
      if (b?.startsWith("v:")) return adminLine(c, { ...st, d: { ...d, vehicle_id: b.slice(2) } }, { ...i, text: "" }, save);
      if (b?.startsWith("d:")) return adminLine(c, { ...st, d: { ...d, driver_id: b.slice(2) } }, { ...i, text: "" }, save);
      return adminLine(c, st, i, save);
    case "service:confirm":
    case "expense:confirm":
    case "bonus:confirm":
    case "deduct:confirm":
      if (i.photo) {
        await save("confirm", { photo: i.photo });
        return adminSummary(c, { ...st, d: { ...d, photo: i.photo } });
      }
      if (b === "save") return adminSave(c, st);
      return adminLine(c, st, i, save);

    // ----- адмін: причина відмови, що зробили -----
    case "reject:reason": {
      const r = await run(A.decideLedger, { id: String(d.id), decision: "reject", reason: b === "skip" ? null : i.text });
      return r.ok ? home(c, "✕ Відхилено, водій отримав причину.") : send(c.chat, `✕ ${esc(r.error)}`);
    }
    case "resolve:text": {
      const r = await run(A.resolveProblem, { id: String(d.id), resolution: b === "skip" ? null : i.text });
      return r.ok ? home(c, "✓ Проблему закрито, водій отримав повідомлення.") : send(c.chat, `✕ ${esc(r.error)}`);
    }
  }
  return home(c);
}

// ---------- кнопки під повідомленнями ----------

async function onButton(c: Ctx, data: string, m: TgMessage) {
  if (data === "x") {
    await editMessage(c.chat, m.message_id, "Скасовано.");
    return home(c);
  }
  if (data === "sw" && c.driver && c.link?.role !== "admin") {
    await setState(c.store, c.chat, { flow: "checkin", step: "plate", d: {} });
    return send(c.chat, "Напишіть 4 цифри номера фури, на яку пересідаєте. Дані по ній з'являться, коли адмін підтвердить.", { buttons: CANCEL });
  }
  if (data.startsWith("f:")) {
    // Кнопки кроку зникають після натискання, щоб не натиснути старе.
    await tgCall("editMessageReplyMarkup", { chat_id: c.chat, message_id: m.message_id, reply_markup: { inline_keyboard: [] } });
    const st = await getState(c.store, c.chat);
    if (!st) return home(c);
    return step(c, st, { text: "", photo: null, caption: "", button: data.slice(2) });
  }
  if (c.link?.role !== "admin") return;
  const [kind, a, b, extra] = data.split(":");
  const key = { C: "truck", L: "ledger", K: "km", V: "vacation", H: "handover", T: "tires", P: "problem" }[kind];
  if (!key) return;
  const id = kind === "P" ? a : b;
  if (!(await buildNotice(`${key}:${id}`, c.store))) {
    await editMessage(c.chat, m.message_id, `${esc(m.text ?? m.caption ?? "")}\n\n<b>Уже вирішено</b>`, undefined, Boolean(m.photo));
    return;
  }
  if (kind === "L" && a === "reject") {
    await setState(c.store, c.chat, { flow: "reject", step: "reason", d: { id } });
    return send(c.chat, "Коротко причина для водія:", { buttons: [[{ text: "Без причини", data: "f:skip" }], ...CANCEL] });
  }
  if (kind === "P") {
    await setState(c.store, c.chat, { flow: "resolve", step: "text", d: { id } });
    return send(c.chat, "Що зробили? Коротко, або «Без опису».", { buttons: [[{ text: "Без опису", data: "f:skip" }], ...CANCEL] });
  }
  const decision = a === "a" ? "approve" : a === "r" ? "reject" : a;
  if (kind === "C") {
    const r = await run(A.decideTruckRequest, { id, vehicle: extra ?? "", decision: a === "r" ? "reject" : a === "a" ? "free" : a });
    if (!r.ok) return send(c.chat, `✕ ${esc(r.error)}`);
    return;
  }
  const action = { L: A.decideLedger, K: A.decideKmReport, V: A.decideVacation, H: A.decideHandover, T: A.decideTireRequest }[kind as "L" | "K" | "V" | "H" | "T"];
  const r = await run(action, { id, decision });
  if (!r.ok) return send(c.chat, `✕ ${esc(r.error)}`);
}

// ---------- допоміжні екрани ----------

async function paidSummary(c: Ctx, d: Record<string, unknown>) {
  const truck = c.driver ? unitsOfDriver(c.vehicles, c.driver.id).truck : null;
  const receipt = d.mode === "later" ? "надішлю пізніше" : d.mode === "not_given" ? `не дали (${esc(String(d.reason ?? ""))}), є фото` : "є";
  return send(c.chat, `💸 <b>${money(Number(d.amount))}</b> · ${esc(String(d.description))}\nФура: ${esc(vehicleName(truck))}\nЧек: ${receipt}`, {
    buttons: [[{ text: "✓ Надіслати", data: "f:send" }], [{ text: "Надіслати · за мій рахунок", data: "f:own" }], ...CANCEL],
  });
}

function periodButtons(today: string): Keyboard {
  const m = today.slice(0, 7);
  const end = addDays(`${addDays(`${m}-28`, 4).slice(0, 7)}-01`, -1);
  const prev = addDays(`${m}-01`, -1);
  const name = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("uk-UA", { month: "long", timeZone: "UTC" });
  // «15 грудня» — місяць у родовому відмінку
  const upTo = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("uk-UA", { day: "numeric", month: "long", timeZone: "UTC" });
  return [
    [{ text: `1–${upTo(`${m}-15`)}`, data: `f:${m}-01_${m}-15` }, { text: `16–${upTo(end)}`, data: `f:${m}-16_${end}` }],
    [{ text: `Увесь ${name(today)}`, data: `f:${m}-01_${end}` }, { text: `Увесь ${name(prev)}`, data: `f:${prev.slice(0, 7)}-01_${prev}` }],
  ];
}

/** Водій на шаблоні «З бронюванням від НП»: питаємо, скільки пошта виплатила сама. */
async function npDriver(c: Ctx) {
  const rows = await c.store.all("pay_templates").catch(() => null);
  return payTerms(c.driver!, withDefaults(rows, orgOf(c.driver))).npOffset;
}

function askPay(c: Ctx) {
  const card = c.driver?.card_number;
  return send(c.chat, "Як видати зарплату?", { buttons: [[{ text: "Готівка", data: "f:cash" }, ...(card ? [{ text: `Карта •••• ${card.slice(-4)}`, data: "f:saved" }] : [])], [{ text: card ? "Інша карта" : "На карту", data: "f:card" }], ...CANCEL] });
}

async function kmSummary(c: Ctx, d: Record<string, unknown>, save: (s: string, p?: Record<string, unknown>) => Promise<void>) {
  await save("confirm", d);
  const pay = d.pay === "card" ? `на карту •••• ${String(d.card ?? "").slice(-4)}, ${esc(String(d.holder ?? ""))}` : "готівкою";
  return send(c.chat, `🛣 <b>${Number(d.km).toLocaleString("uk-UA")} км</b> за ${formatDate(String(d.from))} – ${formatDate(String(d.to))}\nСкрін: є${d.np != null ? `\nПошта виплатила: ${money(Number(d.np))}${d.npPhoto ? " (скрін є)" : ""}` : ""}\nЗП: ${pay}`, { buttons: [[{ text: "✓ Надіслати", data: "f:send" }], ...CANCEL] });
}

async function balance(c: Ctx) {
  const all = await (await import("../data")).loadAll();
  const month = c.today.slice(0, 7);
  const p = draftPayslip(c.driver!, month, { ledger: all.ledger, acts: all.acts, actLines: all.actLines, allVehicles: all.allVehicles, handovers: all.handovers, kmReports: all.kmReports, payTemplates: all.payTemplates });
  const lines = p.lines.slice(-6).map((l) => `${formatDate(l.date)} · ${esc(l.description)} · ${l.amount > 0 ? "+" : ""}${money(l.amount)}`);
  return send(c.chat, [
    `💰 <b>Мій рахунок</b>, ${new Date(`${c.today}T12:00:00Z`).toLocaleDateString("uk-UA", { month: "long", year: "numeric", timeZone: "UTC" })}`,
    `З минулого місяця: ${money(p.opening)}`,
    `Нараховано: +${money(p.plus)} · Утримано: ${money(p.minus)}`,
    `<b>До виплати зараз: ${money(p.closing)}</b>`,
    p.pending ? `Чекає на затвердження: ${p.pending}` : null,
    lines.length ? `\nОстанні записи:\n${lines.join("\n")}` : null,
  ].filter(Boolean).join("\n"));
}

/** Змінний водій пересідає: сам лише просить, ставить адмін. */
const SWITCH: Keyboard = [[{ text: "🔁 Я на іншій фурі", data: "sw" }]];

async function truckCard(c: Ctx) {
  const { truck, trailer } = unitsOfDriver(c.vehicles, c.driver!.id);
  if (!truck) return send(c.chat, "За вами ще не закріплено фуру.");
  const docs = (await c.store.all("documents")).filter((x) => !x.archived_at && x.expires_on && [truck.id, trailer?.id, c.driver!.id].includes(x.vehicle_id ?? x.driver_id ?? "") && daysBetween(c.today, x.expires_on) <= 30);
  return send(c.chat, [
    `🚛 <b>${esc(vehicleName(truck))}</b> · ${esc([truck.make, truck.model, truck.power_hp].filter(Boolean).join(" "))}`,
    `Пробіг: ${truck.odometer_km?.toLocaleString("uk-UA") ?? "—"} км${truck.next_service_km && truck.odometer_km ? ` · до ТО ${(truck.next_service_km - truck.odometer_km).toLocaleString("uk-UA")} км` : ""}`,
    trailer ? `Причіп: ${esc(vehicleName(trailer))}${trailer.axles ? `, ${trailer.axles} осі` : ""}` : "Без причепа",
    docs.length ? `\n📄 Скоро закінчуються:\n${docs.map((x) => `• ${esc(x.doc_type)} — до ${formatDate(x.expires_on)}`).join("\n")}` : "📄 Документи в порядку на 30 днів",
  ].join("\n"), { buttons: SWITCH });
}

async function startCheckIn(c: Ctx) {
  const { truck, trailer } = unitsOfDriver(c.vehicles, c.driver!.id);
  await setState(c.store, c.chat, { flow: "checkin", step: "truck", d: {} });
  if (!truck) {
    await setState(c.store, c.chat, { flow: "checkin", step: "plate", d: {} });
    return send(c.chat, `Вітаю, ${esc(c.driver!.full_name)}! За вами ще не закріплено фуру. Напишіть 4 цифри номера фури, на якій ви зараз.`, { removeMenu: true });
  }
  return send(c.chat, `Вітаю, ${esc(c.driver!.full_name)}!\nВаша машина <b>${esc(vehicleName(truck))}</b>${trailer ? ` + причіп <b>${esc(vehicleName(trailer))}</b>` : ""}?`, {
    buttons: [[{ text: "Так", data: "f:yes" }, { text: "Інша", data: "f:other" }]],
  });
}

async function checkInKm(c: Ctx) {
  await setState(c.store, c.chat, { flow: "checkin", step: "km", d: {} });
  return send(c.chat, "Останнє: впишіть пробіг з одометра цифрами.");
}

async function approvals(c: Ctx) {
  const s = c.store;
  const me = await getRole();
  const pay = (r: unknown) => me.role === "admin" && me.pay.includes(orgOf(r));
  const keys = [
    ...(await s.all("driver_ledger")).filter((e) => e.status === "pending" && pay(e)).map((e) => `ledger:${e.id}`),
    ...(await s.all("km_reports")).filter((e) => e.status === "pending" && pay(e)).map((e) => `km:${e.id}`),
    ...(await s.all("handovers")).filter((e) => e.status === "pending").map((e) => `handover:${e.id}`),
    ...(await s.all("drivers")).filter((x) => x.requested_vehicle_id).map((x) => `truck:${x.id}`),
    ...(await s.all("calendar_events")).filter((e) => e.status === "pending").map((e) => `vacation:${e.id}`),
    ...(await s.all("tire_requests")).filter((e) => e.status === "pending").map((e) => `tires:${e.id}`),
  ];
  if (!keys.length) return send(c.chat, "✓ Усе вирішено, нічого не чекає.");
  await send(c.chat, `Чекають на рішення: <b>${keys.length}</b>`);
  for (const k of keys) await sendNotice(c, k);
}

async function problems(c: Ctx) {
  const open = (await c.store.all("problems")).filter((p) => p.status === "open");
  if (!open.length) return send(c.chat, "✓ Відкритих проблем немає.");
  for (const p of open) await sendNotice(c, `problem:${p.id}`);
}

/** Надіслати одне повідомлення з кнопками в цей чат і запам'ятати його. */
async function sendNotice(c: Ctx, key: string) {
  const n = await buildNotice(key, c.store);
  if (!n) return;
  const url = n.photo ? await c.store.fileUrl(n.photo) : null;
  const sent = url ? await sendPhoto(c.chat, url, n.text, { buttons: n.buttons }) : await send(c.chat, n.text, { buttons: n.buttons });
  if (sent?.message_id) await c.store.insert("tg_notices", { key, chat_id: c.chat, message_id: sent.message_id, photo: Boolean(url), text: n.text, created_at: new Date().toISOString() });
}

// ---------- адмін: рядок → запис ----------

async function adminLine(c: Ctx, st: State, i: Input, save: (s: string, p?: Record<string, unknown>) => Promise<void>) {
  const d = { ...st.d };
  const line = i.text || i.caption;
  if (i.photo) d.photo = i.photo;
  if (line) {
    const drivers = await c.store.all("drivers");
    const p = parseLine(line, c.vehicles, drivers);
    if (p.vehicles.length === 1) d.vehicle_id = p.vehicles[0].id;
    else if (p.vehicles.length > 1) d.choices = p.vehicles.map((v) => v.id);
    if (p.driver) d.driver_id = p.driver.id;
    if (p.amount != null) d.amount = p.amount;
    if (p.description) d.description = p.description;
    else if (st.step === "pick" && !p.vehicles.length && !p.driver && p.amount == null && line) d.description = line;
  }
  const needDriver = st.flow === "bonus" || st.flow === "deduct";
  const needVehicle = st.flow === "service" || st.flow === "expense";
  const next = { ...st, step: "pick", d };
  // 1) фура
  if (!d.vehicle_id && Array.isArray(d.choices) && d.choices.length) {
    await setState(c.store, c.chat, { ...next, d: { ...d, choices: null } });
    return send(c.chat, "Таких фур кілька. Яка?", { buttons: [...(d.choices as string[]).map((id) => [{ text: vehicleName(c.vehicles.find((v) => v.id === id)), data: `f:v:${id}` }]), ...CANCEL] });
  }
  if (!d.vehicle_id && needVehicle) {
    await setState(c.store, c.chat, next);
    return send(c.chat, "Яка фура? Напишіть 4 цифри номера.", { buttons: CANCEL });
  }
  // 2) водій: якщо не написали — пропонуємо екіпаж фури
  if (!d.driver_id && needDriver) {
    await setState(c.store, c.chat, next);
    const v = c.vehicles.find((x) => x.id === d.vehicle_id);
    const crew = v ? crewOf(v) : [];
    const drivers = await c.store.all("drivers");
    return send(c.chat, "Який водій? Напишіть прізвище.", { buttons: [...crew.map((id) => [{ text: drivers.find((x) => x.id === id)?.full_name ?? id, data: `f:d:${id}` }]), ...CANCEL] });
  }
  // 3) сума
  if (d.amount == null) {
    await setState(c.store, c.chat, next);
    return send(c.chat, "Яка сума?", { buttons: CANCEL });
  }
  if (!d.description) d.description = st.flow === "service" ? "сервіс" : "без опису";
  await save("confirm", d);
  return adminSummary(c, { ...st, d });
}

const FLOW_LABEL: Record<string, string> = { service: "Сервіс", expense: "Витрата", bonus: "Водію +", deduct: "З водія −" };

async function adminSummary(c: Ctx, st: State) {
  const d = st.d;
  const v = c.vehicles.find((x) => x.id === d.vehicle_id);
  const driver = d.driver_id ? (await c.store.all("drivers")).find((x) => x.id === d.driver_id) : null;
  const cat = st.flow === "service" ? "repair" : guessCategory(String(d.description ?? ""));
  const parts = [
    FLOW_LABEL[st.flow],
    v ? vehicleName(v) : null,
    driver ? driver.full_name : null,
    String(d.description ?? ""),
    money(Number(d.amount)),
    d.photo ? "з чеком" : "без чека",
  ].filter(Boolean);
  const effect = st.flow === "bonus" ? "\nФірма винна водію, витрата на фурі" : st.flow === "deduct" ? "\nВодій винен фірмі, витрата на фурі" : `\nКатегорія: ${EXPENSE_CATEGORY[cat]}`;
  return send(c.chat, `<b>${esc(parts.join(" · "))}</b>${effect}\n\nМожна ще надіслати фото чека.`, {
    buttons: [[{ text: "✓ Записати", data: "f:save" }], ...CANCEL],
  });
}

async function adminSave(c: Ctx, st: State) {
  const d = st.d;
  const receipt = await fileFrom(d.photo, "chek.jpg");
  const description = String(d.description ?? "");
  const amount = String(d.amount);
  const category = st.flow === "service" ? "repair" : guessCategory(description);
  let r: RunResult;
  if (st.flow === "service" || st.flow === "expense") {
    r = await run(A.createExpense, { vehicle_id: String(d.vehicle_id), category, amount, description, driver_id: (d.driver_id as string) ?? null, receipt, back: "/" });
  } else if (st.flow === "deduct") {
    r = d.vehicle_id
      ? await run(A.createExpense, { vehicle_id: String(d.vehicle_id), category, amount, description, driver_id: String(d.driver_id), deduct_from_driver: "on", receipt })
      : await run(A.addLedgerEntry, { driver_id: String(d.driver_id), kind: "deduction", amount, description, receipt });
  } else {
    r = await run(A.addLedgerEntry, {
      driver_id: String(d.driver_id), kind: d.vehicle_id ? "reimburse" : "bonus", amount, description, vehicle_id: (d.vehicle_id as string) ?? null,
      also_expense: d.vehicle_id ? "on" : null, category, receipt,
    });
  }
  if (!r.ok) return send(c.chat, `✕ ${esc(r.error)}`, { buttons: CANCEL });
  if (st.flow === "bonus" || st.flow === "deduct") await notifyDriver(String(d.driver_id), `${st.flow === "bonus" ? "➕" : "➖"} ${esc(description)}: ${st.flow === "bonus" ? "+" : "−"}${money(Number(d.amount))} у вашому рахунку.`);
  return home(c, "✓ Записано.");
}
