import { Bot, CircleCheck, CircleX, KeyRound, Link2, MessageCircle, Power, Smartphone, UserRound } from "lucide-react";
import { BotSimulator, ChatView } from "@/components/bot-chat";
import { Badge, Card, PageHeader } from "@/components/ui";
import { connectBot, createAdminCode, deleteLink, toggleLink } from "@/lib/bot/actions";
import { PendingButton } from "@/components/pending-button";
import { ADMIN_CHAT, buildExamples } from "@/lib/bot/examples";
import { ADMIN_MENU, DRIVER_MENU } from "@/lib/bot/handler";
import { botStatus } from "@/lib/bot/setup";
import { loadAll } from "@/lib/data";
import { formatDate } from "@/lib/domain";
import { getOrgStore, supabaseConfigured } from "@/lib/store";
import { requireAdmin } from "@/lib/session";

/** Telegram-бот: підключення, хто прив'язаний, перевірка без справжнього бота і приклади. */
export default async function TelegramPage({ searchParams }: PageProps<"/telegram">) {
  const me = await requireAdmin();
  // Бот один на всіх: під'єднує його лише наша фірма, партнер прив'язує до нього себе й своїх водіїв.
  const main = me.main && me.org === "main";
  const sp = await searchParams;
  const d = await loadAll();
  const store = await getOrgStore();
  const links = (await store.all("tg_links")).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const status = await botStatus();
  const demo = !supabaseConfigured();
  const code = typeof sp.code === "string" ? sp.code : null;
  const err = typeof sp.err === "string" ? sp.err : null;
  const activeDrivers = d.drivers.filter((x) => (x.org_id ?? "main") === me.org).filter((x) => x.status !== "inactive");
  const linkedIds = new Set(links.filter((l) => l.active && l.driver_id).map((l) => l.driver_id));
  const newDriver = activeDrivers.find((x) => !linkedIds.has(x.id) && !x.checked_in_at && x.phone) ?? activeDrivers.find((x) => !linkedIds.has(x.id) && x.phone);
  const newTruck = newDriver ? d.vehicles.find((v) => v.current_driver_id === newDriver.id || v.second_driver_id === newDriver.id) : undefined;
  const examples = !main ? [] : await buildExamples(newDriver?.phone ? { phone: newDriver.phone, odometer: newTruck?.odometer_km ?? null } : null);
  const adminLink = links.find((l) => l.role === "admin" && l.chat_id === ADMIN_CHAT) ?? links.find((l) => l.role === "admin" && l.chat_id);
  const simDrivers = activeDrivers
    .filter((x) => x.phone)
    .map((x) => {
      const l = links.find((k) => k.driver_id === x.id && k.active && k.chat_id);
      return { chat: l?.chat_id ?? `9${x.id.replace(/\D/g, "").padStart(5, "0")}`, name: x.full_name, phone: x.phone, linked: Boolean(l) };
    })
    .sort((a, b) => Number(b.linked) - Number(a.linked));
  const step = (ok: boolean, text: React.ReactNode) => (
    <li className="flex items-start gap-2">
      {ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <CircleX className="mt-0.5 size-4 shrink-0 text-zinc-400" />}
      <span>{text}</span>
    </li>
  );

  return (
    <>
      <PageHeader title="Telegram-бот" subtitle="Водії надсилають витрати, проблеми й кілометри, ви затверджуєте одною кнопкою." />
      {err && <p className="mb-4 rounded-2xl bg-rose-50 p-3 text-sm text-rose-800">{err}</p>}
      {sp.connected && <p className="mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">✓ Бот під’єднано. Напишіть йому /start.</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {main && <Card title="Підключення">
          <ol className="space-y-2 text-sm">
            {step(status.token, <>Створити бота в <b>@BotFather</b> і вставити токен у налаштування хостингу як <code className="rounded bg-zinc-100 px-1">TELEGRAM_BOT_TOKEN</code> (не в чат).</>)}
            {!demo && step(Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), <>Сервісний ключ бази в <code className="rounded bg-zinc-100 px-1">SUPABASE_SERVICE_ROLE_KEY</code>: бот пише в базу від свого імені.</>)}
            {step(Boolean(status.appUrl), <>Адреса програми в <code className="rounded bg-zinc-100 px-1">APP_URL</code>{status.appUrl ? `: ${status.appUrl}` : ""}.</>)}
            {step(Boolean(status.webhook), <>Під’єднати бота до програми{status.webhook ? <> · <span className="text-zinc-500">{status.webhook}</span></> : null}.</>)}
            {step(links.some((l) => l.role === "admin" && l.chat_id), <>Кожен адмін прив’язує свій Telegram кодом нижче.</>)}
          </ol>
          {status.username && <p className="mt-3 text-sm">Бот: <a href={`https://t.me/${status.username}`} target="_blank" className="font-medium text-sky-700 underline">@{status.username}</a></p>}
          {status.lastError && <p className="mt-2 text-xs text-rose-700">Остання помилка Telegram: {status.lastError}</p>}
          <form action={connectBot} className="mt-3">
            <button className="btn" disabled={!status.token}><Power className="size-4" /> {status.webhook ? "Під’єднати ще раз" : "Під’єднати бота"}</button>
          </form>
          {!status.token && <p className="mt-2 text-xs text-zinc-500">{demo ? "Це демо: справжнього бота немає. Перевірте, як він працює, у телефонах нижче." : "Без токена бот мовчить, а все видно в дзвіночку програми."}</p>}
        </Card>}

        <Card title="Хто в боті">
          <form action={createAdminCode} className="mb-3 flex flex-wrap items-end gap-2 rounded-2xl bg-zinc-50 p-3">
            <div className="min-w-0 flex-1">
              <label className="label">Адмін (ім’я в повідомленнях)</label>
              <input name="name" placeholder={main ? "Назар" : "Ваше ім'я"} className="field" />
            </div>
            <PendingButton className="btn"><KeyRound className="size-4" /> Код для входу</PendingButton>
          </form>
          {code && (
            <div className="mb-3 rounded-2xl border-2 border-sky-400 bg-sky-50 p-3 text-sm">
              Надішліть боту: <b className="font-mono text-lg tracking-widest">/start {code}</b>
              {status.username && <> або відкрийте <a className="font-medium text-sky-700 underline" href={`https://t.me/${status.username}?start=${code}`} target="_blank">посилання</a></>}
              <div className="text-xs text-zinc-500">Код одноразовий.</div>
            </div>
          )}
          <p className="mb-2 flex items-center gap-1.5 text-xs text-zinc-500"><Smartphone className="size-3.5" /> Водії входять самі: /start і «Поділитися номером». Номер має збігатися з карткою водія.</p>
          <ul className="divide-y divide-zinc-100 text-sm">
            {links.map((l) => (
              <li key={l.id} className="flex items-center gap-2 py-2">
                {l.role === "admin" ? <UserRound className="size-4 shrink-0 text-sky-600" /> : <MessageCircle className="size-4 shrink-0 text-zinc-500" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{l.name} <span className="font-normal text-zinc-500">· {l.role === "admin" ? "адмін" : "водій"}</span></div>
                  <div className="text-xs text-zinc-500">{l.chat_id ? <>прив’язано {formatDate(l.linked_at?.slice(0, 10) ?? null)}{l.tg_username ? ` · @${l.tg_username}` : ""}</> : <>чекає на код {l.code}</>}</div>
                </div>
                {!l.active && <Badge tone="bg-zinc-100 text-zinc-600">вимкнено</Badge>}
                <form action={toggleLink}>
                  <input type="hidden" name="id" value={l.id} />
                  <PendingButton className="btn-ghost py-1 text-xs">{l.active ? "Вимкнути" : "Увімкнути"}</PendingButton>
                </form>
                <form action={deleteLink}>
                  <input type="hidden" name="id" value={l.id} />
                  <PendingButton className="btn-ghost px-2 py-1 text-xs text-rose-600" confirm={`Видалити «${l.name}» з бота назовсім?`}>Видалити</PendingButton>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Симулятор і приклади працюють на демо-даних нашої фірми, тому партнер їх не бачить. */}
      {main && <>
      <section data-demo-hide="" className="mt-6">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold"><Bot className="size-5 text-sky-600" /> Перевірити бота тут</h2>
        <p className="mb-3 text-sm text-zinc-500">
          Два телефони: водій і адмін. Пишіть і натискайте кнопки, як у Telegram. {demo ? "Усе, що зробите, з’явиться в програмі (демо-дані)." : "Тут окрема копія демо-даних: справжні записи не зміняться."}
        </p>
        <BotSimulator drivers={simDrivers} admin={{ chat: adminLink?.chat_id ?? ADMIN_CHAT, name: adminLink?.name ?? "Адмін" }} />
      </section>

      <section className="mt-8">
        <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold"><Link2 className="size-5 text-zinc-500" /> Як це виглядає</h2>
        <p className="mb-3 text-sm text-zinc-500">Справжні розмови з ботом на демо-даних.</p>
        <div className="space-y-3">
          {examples.map((ex, i) => (
            <details key={ex.id} open={i === 0} className="tile p-4">
              <summary className="cursor-pointer font-medium">{ex.title}</summary>
              <div className={`mt-3 grid gap-4 ${ex.panes.length > 1 ? "md:grid-cols-2" : "md:max-w-md"}`}>
                {ex.panes.map(([chat, title]) => <ChatView key={chat} title={title} chat={ex.chats[chat] ?? { msgs: [], menu: null, askContact: null }} />)}
              </div>
            </details>
          ))}
        </div>
      </section>
      </>}

      <section className="mt-8 grid gap-4 md:grid-cols-2">
        <Card title="Меню водія">
          <div className="grid gap-1">{DRIVER_MENU.map((r, i) => <div key={i} className="grid grid-cols-2 gap-1">{r.map((t) => <span key={t} className="rounded-lg bg-zinc-100 px-2 py-1.5 text-center text-xs">{t}</span>)}</div>)}</div>
          <p className="mt-2 text-xs text-zinc-500">Усе, що вносить водій, чекає на затвердження. Колеса, передачу машини й документи — у кабінеті.</p>
        </Card>
        <Card title="Меню адміна">
          <div className="grid gap-1">{ADMIN_MENU.map((r, i) => <div key={i} className="grid grid-cols-2 gap-1">{r.map((t) => <span key={t} className="rounded-lg bg-zinc-100 px-2 py-1.5 text-center text-xs">{t}</span>)}</div>)}</div>
          <p className="mt-2 text-xs text-zinc-500">Записується одразу. Файл чи фото рахунку з підписом «що куди» йде у «Вхідні».</p>
        </Card>
      </section>
    </>
  );
}
