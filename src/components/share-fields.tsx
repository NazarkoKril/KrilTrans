import type { Owner } from "@/lib/types";

const OPTIONS = [
  { name: "share_gps", label: "GPS", hint: "його фури на вашій карті", on: (o?: Owner) => o?.share_gps !== false },
  { name: "share_money", label: "Гроші", hint: "його витрати й доходи у ваших підсумках", on: (o?: Owner) => o?.share_money === true },
  { name: "share_pay", label: "Зарплата", hint: "зарплата його водіїв, погодження їхніх витрат і закриття місяця", on: (o?: Owner) => o?.share_pay === true },
] as const;

/** Що з кабінету партнера показувати в нашій фірмі. */
export function ShareFields({ owner }: { owner?: Owner }) {
  return (
    <fieldset className="group grid gap-2 text-sm">
      <legend className="label">Що показувати в мене</legend>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="shared" defaultChecked={owner?.shared !== false} className="mt-0.5 size-4 shrink-0 accent-zinc-900" />
        <span>Фури й ремонти<span className="block text-xs text-zinc-500">стан, документи, проблеми, ТО, шини, екіпаж</span></span>
      </label>
      {OPTIONS.map((x) => (
        <label key={x.name} className="ml-6 flex items-start gap-2 group-has-[input[name=shared]:not(:checked)]:pointer-events-none group-has-[input[name=shared]:not(:checked)]:opacity-40">
          <input type="checkbox" name={x.name} defaultChecked={x.on(owner)} className="mt-0.5 size-4 shrink-0 accent-zinc-900" />
          <span>{x.label}<span className="block text-xs text-zinc-500">{x.hint}</span></span>
        </label>
      ))}
    </fieldset>
  );
}
