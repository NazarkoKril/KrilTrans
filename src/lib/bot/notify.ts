import "server-only";
import { formatDate, vehicleName } from "../domain";
import { PROBLEM_SCOPE } from "../problems";
import { baseStore, getServiceStore, getStore, MAIN_ORG, orgOf, orgStore, scopeOf, scopesOf, supabaseConfigured, demoView, type Store } from "../store";
import { botContext } from "./context";
import { wheelPositions } from "../tires";
import { editMessage, esc, send, sendPhoto, type Keyboard } from "./tg";

/** Кабінет, у якому щось сталося: сповіщення йдуть лише його адмінам. */
async function noticeOrg(): Promise<string> {
  const bot = botContext();
  if (bot) return bot.actor?.org ?? MAIN_ORG;
  return (await (await import("../session")).getRole()).org;
}

/** Водій у базі не бачить, хто з адмінів прив'язаний до бота, тож читаємо сервісним ключем. */
async function rawStore(): Promise<Store> {
  const service = !botContext() && supabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY && !(await demoView());
  return service ? getServiceStore() : baseStore();
}

/** Сховище для сповіщень: лише кабінет, у якому щось сталося (нашій фірмі — ще й фури, які ведемо). */
async function noticeStore(): Promise<Store> {
  const raw = await rawStore();
  return orgStore(raw, await scopeOf(raw, await noticeOrg()));
}

/**
 * Чати адмінів кабінету. Якщо ведемо фури партнера як свої, його сповіщення
 * отримують і наші адміни. Старий список з налаштувань (TELEGRAM_OWNER_CHAT_IDS) — лише наш.
 */
export async function adminChats(of?: { store: Store; org: string }, about: "scope" | "pay" = "scope"): Promise<string[]> {
  const org = of?.org ?? (await noticeOrg());
  const raw = of?.store ?? (await rawStore());
  const orgs = org === MAIN_ORG || !(await scopesOf(raw, MAIN_ORG))[about].includes(org) ? [org] : [org, MAIN_ORG];
  const linked = (await raw.all("tg_links")).filter((l) => l.role === "admin" && l.active && l.chat_id && orgs.includes(orgOf(l))).map((l) => l.chat_id!);
  const env = (orgs.includes(MAIN_ORG) ? process.env.TELEGRAM_OWNER_CHAT_IDS ?? "" : "").split(",").map((x) => x.trim()).filter(Boolean);
  return [...new Set([...linked, ...env])];
}

export const appUrl = (path = "") => (process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, "")}${path}` : null);

type Notice = { text: string; buttons: Keyboard; photo: string | null };

const money = (n: number) => `${Math.round(n).toLocaleString("uk-UA")} ₴`;

/**
 * Повідомлення з кнопками для того, що чекає рішення адміна. Будується з
 * запису в базі, тож однакове і одразу після подачі, і в списку «Погодження».
 */
export async function buildNotice(key: string, store?: Store): Promise<Notice | null> {
  const s = store ?? (await getStore());
  const [kind, id] = key.split(":");
  const drivers = await s.all("drivers");
  const vehicles = await s.all("vehicles");
  const who = (dId: string | null | undefined) => drivers.find((x) => x.id === dId);
  const veh = (vId: string | null | undefined) => vehicles.find((x) => x.id === vId);
  const open = appUrl("/payroll#approvals");
  const more: Keyboard = open ? [[{ text: "Відкрити в програмі", url: open }]] : [];

  if (kind === "ledger") {
    const e = (await s.all("driver_ledger")).find((x) => x.id === id);
    if (!e || e.status !== "pending") return null;
    const d = who(e.driver_id);
    const lines = [
      `💸 <b>${esc(d?.full_name ?? "Водій")}</b> заплатив <b>${money(e.amount)}</b>`,
      `${esc(e.description ?? "")}${e.vehicle_id ? ` · ${esc(vehicleName(veh(e.vehicle_id)))}` : ""}`,
      e.no_receipt === "later" ? "Чек дошле пізніше" : e.no_receipt === "not_given" ? "Чека не дали, є фото" : e.receipt_path ? "Чек є" : null,
      e.payer === "driver" ? "Водій каже: за його рахунок" : null,
      `${formatDate(e.on_date)} · чекає на затвердження`,
    ];
    return {
      text: lines.filter(Boolean).join("\n"),
      photo: e.receipt_path,
      buttons: [
        [{ text: "Фірма · компенсовано", data: `L:company_paid:${id}` }, { text: "Фірма · до зарплати", data: `L:company:${id}` }],
        [{ text: "За рахунок водія", data: `L:driver:${id}` }, { text: "Відхилити", data: `L:reject:${id}` }],
        ...more,
      ],
    };
  }
  if (kind === "km") {
    const r = (await s.all("km_reports")).find((x) => x.id === id);
    if (!r || r.status !== "pending") return null;
    const pay = r.pay_method === "card" ? `на карту ${r.card_number ? `•••• ${r.card_number.slice(-4)}` : ""}${r.card_holder ? `, ${esc(r.card_holder)}` : ""}` : "готівкою";
    return {
      text: [`📸 <b>${esc(who(r.driver_id)?.full_name ?? "Водій")}</b>: ${r.km.toLocaleString("uk-UA")} км`, r.period_from && r.period_to ? `за ${formatDate(r.period_from)} – ${formatDate(r.period_to)}` : `за ${r.month}`, `ЗП ${pay}`, "Чекає на затвердження"].join("\n"),
      photo: r.screenshot_path,
      buttons: [[{ text: "✓ Затвердити", data: `K:a:${id}` }, { text: "Відхилити", data: `K:r:${id}` }], ...more],
    };
  }
  if (kind === "vacation") {
    const e = (await s.all("calendar_events")).find((x) => x.id === id);
    if (!e || e.status !== "pending") return null;
    return {
      text: [`🌴 <b>${esc(who(e.driver_id)?.full_name ?? "Водій")}</b> просить відпустку`, `${formatDate(e.starts_on)} – ${formatDate(e.ends_on)}`, e.notes ? esc(e.notes) : null].filter(Boolean).join("\n"),
      photo: null,
      buttons: [[{ text: "✓ Погодити", data: `V:a:${id}` }, { text: "Відмовити", data: `V:r:${id}` }], ...more],
    };
  }
  if (kind === "truck") {
    const x = who(id);
    const v = veh(x?.requested_vehicle_id);
    if (!x || !v) return null;
    const now = vehicles.find((y) => y.current_driver_id === id || y.second_driver_id === id);
    const slots = [v.current_driver_id, v.second_driver_id];
    const cb = (a: string) => `C:${a}:${id}:${v.id.slice(0, 8)}`;
    return {
      text: [`🚚 <b>${esc(x.full_name)}</b> пересідає на ${esc(vehicleName(v))}`, `Зараз: ${now ? esc(vehicleName(now)) : "без фури"}`, `На тій фурі: ${esc(slots.map((s) => who(s)?.full_name).filter(Boolean).join(", ") || "нікого")}`, "Поки не підтвердите, водій її даних не бачить."].join("\n"),
      photo: null,
      buttons: [
        ...(slots.includes(null) ? [[{ text: slots.some(Boolean) ? "✓ Другим водієм" : "✓ Підтвердити", data: cb("a") }]] : []),
        ...slots.flatMap((s, i) => (s ? [[{ text: `✓ Замість: ${who(s)?.full_name ?? "водія"}`, data: cb(String(i)) }]] : [])),
        [{ text: "Відхилити", data: cb("r") }],
        ...more,
      ],
    };
  }
  if (kind === "handover") {
    const h = (await s.all("handovers")).find((x) => x.id === id);
    if (!h || h.status !== "pending") return null;
    return {
      text: [
        `🔁 <b>Передача ${esc(vehicleName(veh(h.vehicle_id)))}</b>`,
        `${esc(h.from_driver_ids.map((x) => who(x)?.full_name).join(", "))} → ${esc(h.to_driver_ids.map((x) => who(x)?.full_name).join(", ") || "кому — не вказано")}`,
        `Пробіг ${h.odometer_km?.toLocaleString("uk-UA") ?? "—"} км · ${formatDate(h.handed_on)}`,
        h.notes ? esc(h.notes) : null,
      ].filter(Boolean).join("\n"),
      photo: null,
      buttons: [[{ text: "✓ Підтвердити", data: `H:a:${id}` }, { text: "Відхилити", data: `H:r:${id}` }], ...more],
    };
  }
  if (kind === "tires") {
    const r = (await s.all("tire_requests")).find((x) => x.id === id);
    if (!r || r.status !== "pending") return null;
    const v = veh(r.vehicle_id);
    const labels = v ? wheelPositions(v) : [];
    return {
      text: [
        `🛞 <b>${esc(who(r.driver_id)?.full_name ?? "Водій")}</b> замінив ${r.positions.length} кол. · ${esc(vehicleName(v))}`,
        esc([r.brand, r.size, r.year ? `${r.year} р.` : null].filter(Boolean).join(" · ")) + (r.is_new ? " · нові" : ` · б/у ${r.km_before ?? 0} км`),
        esc(r.positions.map((p) => labels.find((x) => x.code === p)?.label ?? p).join("; ")),
        r.note ? esc(r.note) : null,
      ].filter(Boolean).join("\n"),
      photo: r.photo_path,
      buttons: [[{ text: "✓ Погодити й поставити", data: `T:a:${id}` }, { text: "Відхилити", data: `T:r:${id}` }], ...more],
    };
  }
  if (kind === "problem") {
    const p = (await s.all("problems")).find((x) => x.id === id);
    if (!p || p.status !== "open") return null;
    const d = who(p.driver_id);
    const trailer = veh(p.trailer_id);
    return {
      text: [
        `🔴 <b>Проблема: ${PROBLEM_SCOPE[p.scope]}</b>`,
        `Фура: ${esc(vehicleName(veh(p.vehicle_id)))}${trailer ? ` · причіп ${esc(vehicleName(trailer))}` : ""}`,
        d ? `Водій: ${esc(d.full_name)}${d.phone ? `, ${esc(d.phone)}` : ""}` : null,
        esc(p.text),
        p.can_drive === false ? "Стоїть" : p.can_drive ? "Їде далі" : null,
      ].filter(Boolean).join("\n"),
      photo: p.photos[0] ?? null,
      buttons: [[{ text: "✓ Проблема вирішена", data: `P:${id}` }]],
    };
  }
  return null;
}

/** Надіслати адмінам те, що чекає рішення, і запам'ятати повідомлення, щоб потім прибрати кнопки. */
export async function postNotice(key: string) {
  const store = await noticeStore();
  const n = await buildNotice(key, store);
  if (!n) return;
  const url = n.photo ? await store.fileUrl(n.photo) : null;
  // Витрати й кілометри водіїв партнера — нам, лише якщо ведемо їхню зарплату.
  for (const chat of await adminChats(undefined, /^(ledger|km):/.test(key) ? "pay" : "scope")) {
    const sent = url ? await sendPhoto(chat, url, n.text, { buttons: n.buttons }) : await send(chat, n.text, { buttons: n.buttons });
    if (sent?.message_id) await store.insert("tg_notices", { key, chat_id: chat, message_id: sent.message_id, photo: Boolean(url), text: n.text, created_at: new Date().toISOString() });
  }
}

/** Рішення ухвалене (у боті чи в програмі): у всіх адмінів замість кнопок — хто і що вирішив. */
export async function closeNotice(key: string, result: string) {
  const store = await getStore();
  const rows = (await store.all("tg_notices")).filter((n) => n.key === key);
  const time = new Date().toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });
  for (const r of rows) {
    await editMessage(r.chat_id, r.message_id, `${r.text}\n\n<b>${esc(result)}</b>, ${time}`, undefined, r.photo);
    await store.remove("tg_notices", r.id);
  }
}

/** Повідомити водія в Telegram, якщо він прив'язаний. */
export async function notifyDriver(driverId: string | null | undefined, text: string, buttons?: Keyboard) {
  if (!driverId) return;
  const store = await getStore();
  const d = (await store.all("drivers")).find((x) => x.id === driverId);
  const chat = d?.telegram_chat_id ?? (await store.all("tg_links")).find((l) => (l.driver_id === driverId || (d?.linked_driver_id && l.driver_id === d.linked_driver_id)) && l.active && l.chat_id)?.chat_id;
  if (chat) await send(chat, text, buttons ? { buttons } : {});
}

/** Хто вирішив: ім'я адміна з прив'язки чи пошта. */
export async function deciderName(email: string | null) {
  if (!email) return "Адмін";
  const link = (await (await getStore()).all("tg_links")).find((l) => l.role === "admin" && (l.email === email || l.name === email));
  return link?.name ?? email.split("@")[0];
}
