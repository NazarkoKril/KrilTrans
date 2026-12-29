"use client";

import { ArrowRightLeft, Info } from "lucide-react";
import { useState } from "react";
import { PendingButton } from "@/components/pending-button";
import { giveTrailer, swapTrailer } from "@/lib/actions";
import { TRAILER_OUT, type TrailerOut } from "@/lib/labels";

export type TrailerOption = { id: string; name: string; /** На якій фурі зараз. */ truck?: string; crew?: string; owner?: string; /** «Ремонт · гальма», якщо причіп не в роботі. */ state?: string };
export type TruckOption = { id: string; name: string; owner: string | null; crew?: string; trailer?: string };
export type OwnerOption = { id: string; name: string; org: string };

/** Куди дівається причіп, який знімаємо: на іншу фуру, стоїть, ремонт, продаж. */
function OutPicker({ title, exchange }: { title: string; exchange?: string }) {
  const [v, setV] = useState<TrailerOut | "swap">("free");
  const value = v === "swap" && !exchange ? "free" : v;
  const items: [string, string][] = [...(exchange ? [["swap", `На фуру ${exchange}`] as [string, string]] : []), ...Object.entries(TRAILER_OUT).map(([k, x]) => [k, x.label] as [string, string])];
  return (
    <fieldset className="pop">
      <legend className="label">{title}</legend>
      <div className="flex flex-wrap gap-1.5">
        {items.map(([k, label]) => (
          <label key={k} className="cursor-pointer">
            <input type="radio" name="old_to" value={k} checked={value === k} onChange={() => setV(k as TrailerOut)} className="peer sr-only" />
            <span className="chip px-3 py-1.5 peer-checked:bg-zinc-900 peer-checked:text-white">{label}</span>
          </label>
        ))}
      </div>
      {value !== "swap" && value !== "free" && <input name="old_note" className="field pop mt-2" placeholder={value === "repair" ? "Що ремонтуємо (необов'язково)" : "Примітка (необов'язково)"} />}
    </fieldset>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="pop flex items-start gap-2 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900"><Info className="mt-px size-4 shrink-0" /><span>{children}</span></p>;
}

/** Вибір причепа для фури: одразу каже, звідки він забирається, і питає, куди йде старий. */
export function TrailerPicker({ current, options }: { current: { id: string; name: string } | null; options: TrailerOption[] }) {
  const [sel, setSel] = useState(current?.id ?? "");
  const next = options.find((o) => o.id === sel);
  const free = options.filter((o) => !o.truck);
  const busy = options.filter((o) => o.truck);
  const label = (o: TrailerOption) => [o.name, o.truck && `зараз на ${o.truck}`, o.state, o.owner].filter(Boolean).join(" · ");
  return (
    <div className="space-y-2">
      <div>
        <label className="label">Причіп</label>
        <select name="trailer_id" aria-label="Причіп" value={sel} onChange={(e) => setSel(e.target.value)} className="field">
          <option value="">— без причепа —</option>
          {current && <option value={current.id}>{current.name}</option>}
          {free.length > 0 && <optgroup label="Вільні">{free.map((o) => <option key={o.id} value={o.id}>{label(o)}</option>)}</optgroup>}
          {busy.length > 0 && <optgroup label="Переставити з іншої фури">{busy.map((o) => <option key={o.id} value={o.id}>{label(o)}</option>)}</optgroup>}
        </select>
      </div>
      {next?.truck && <Notice key={next.id}>Причіп {next.name} забирається з фури <b>{next.truck}</b>{next.crew ? ` (${next.crew})` : ""}. {current ? `Нижче виберіть, чи віддати їй ${current.name}, інакше вона лишиться без причепа.` : "Вона лишиться без причепа."}</Notice>}
      {next && !next.truck && next.state && <Notice key={next.id}>Цей причіп зараз не в роботі: <b>{next.state}</b>. Після збереження він буде за цією фурою.</Notice>}
      {current && sel !== current.id && <OutPicker key={next?.truck ?? ""} title={`Куди йде ${current.name}`} exchange={next?.truck} />}
    </div>
  );
}

/** «Чиї фури»: поставити на цю фуру інший причіп. */
export function SwapTrailerForm({ truck, current, options }: { truck: string; current: { id: string; name: string } | null; options: TrailerOption[] }) {
  return (
    <form action={swapTrailer} className="space-y-3">
      <input type="hidden" name="id" value={truck} />
      <TrailerPicker key={current?.id ?? ""} current={current} options={options} />
      <PendingButton className="btn py-1.5 text-xs"><ArrowRightLeft className="size-3.5" /> {current ? "Замінити причіп" : "Поставити причіп"}</PendingButton>
    </form>
  );
}

/** «Чиї фури»: віддати причіп іншому власнику і, якщо треба, одразу на його фуру. */
export function GiveTrailerForm({ trailer, holder, owner, org, owners, trucks }: { trailer: { id: string; name: string }; holder?: { id: string; name: string }; owner: string | null; org: string; owners: OwnerOption[]; trucks: TruckOption[] }) {
  const [to, setTo] = useState("");
  const target = owners.find((o) => o.id === to);
  const sameOrg = target?.org === org;
  const stay = Boolean(holder && sameOrg);
  const [truck, setTruck] = useState("");
  const list = trucks.filter((t) => t.owner === to && t.id !== holder?.id);
  const place = truck && list.some((t) => t.id === truck) ? truck : truck === "none" || !stay ? "none" : "stay";
  const chosen = list.find((t) => t.id === place);
  return (
    <form action={giveTrailer} className="space-y-3">
      <input type="hidden" name="trailer_id" value={trailer.id} />
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <label className="label">Власник причепа {trailer.name}</label>
          <select name="owner_id" required value={to} onChange={(e) => { setTo(e.target.value); setTruck(""); }} aria-label="Новий власник причепа" className="field">
            <option value="" disabled>Виберіть власника</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name}{o.id === owner ? " (зараз)" : ""}{o.org !== "main" ? " · окремий кабінет" : ""}</option>)}
          </select>
        </div>
        {to && (
          <div className="pop">
            <label className="label">За якою фурою</label>
            <select name="to" value={place} onChange={(e) => setTruck(e.target.value)} aria-label="За якою фурою" className="field">
              {stay && <option value="stay">Лишити за {holder!.name}</option>}
              <option value="none">Без фури</option>
              {list.map((t) => <option key={t.id} value={t.id}>{t.name}{t.trailer ? ` · зараз з ${t.trailer}` : " · без причепа"}</option>)}
            </select>
          </div>
        )}
      </div>
      {to && holder && place !== "stay" && <Notice key={place}>Причіп забирається з фури <b>{holder.name}</b>, вона лишиться без причепа.</Notice>}
      {to && target?.org !== org && <p className="text-xs text-zinc-500">Причіп перейде в окремий кабінет разом із документами, шинами й відкритими проблемами.</p>}
      {to && place === "none" && <OutPicker title={`Що з причепом ${trailer.name}`} />}
      {chosen?.trailer && <OutPicker key={chosen.id} title={`Куди йде ${chosen.trailer}, що зараз за ${chosen.name}`} />}
      <PendingButton className="btn py-1.5 text-xs">Зберегти</PendingButton>
    </form>
  );
}
