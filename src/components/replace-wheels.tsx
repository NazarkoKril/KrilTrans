import { PendingButton } from "@/components/pending-button";
import { Send, Wrench } from "lucide-react";
import { FileInput } from "@/components/file-input";
import { driverReplaceWheels, replaceWheels } from "@/lib/actions";
import { axlesOf, openProblem, wheelPositions, wheelState, type WheelState } from "@/lib/tires";
import type { Tire, TireEvent, Vehicle } from "@/lib/types";

const TONE: Record<WheelState, string> = {
  ok: "bg-zinc-800",
  worn: "bg-amber-600",
  problem: "bg-rose-600",
  empty: "bg-zinc-200",
};

/**
 * Вибір кількох коліс без JavaScript: кожне колесо — чекбокс у вигляді шини на своїй осі.
 * Вибране колесо світиться синім. Лічильник «вибрано» рахує CSS.
 */
function WheelPicker({ units, tires, events }: { units: Vehicle[]; tires: Tire[]; events: TireEvent[] }) {
  return (
    <div className={`grid gap-3 ${units.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
      {units.map((v) => {
        const positions = wheelPositions(v);
        const axles = axlesOf(v);
        const dual = axles.some((n) => n === 2);
        const wheel = (code: string) => {
          const p = positions.find((x) => x.code === code)!;
          const t = tires.find((x) => x.vehicle_id === v.id && x.position === code && x.status === "on" && x.kind !== "rim");
          const state = wheelState(t, openProblem(events, v.id, code));
          return (
            <label key={code} title={p.label} className="cursor-pointer">
              <input type="checkbox" name="wheel" value={`${v.id}:${code}`} className="peer sr-only" />
              <span className={`block h-11 w-5 rounded-md ring-offset-2 transition peer-checked:bg-sky-500 peer-checked:ring-2 peer-checked:ring-sky-500 peer-focus-visible:ring-2 peer-focus-visible:ring-zinc-400 ${TONE[state]}`} />
            </label>
          );
        };
        const side = (n: number, axle: number, s: "L" | "R") => {
          const codes = n === 2 ? (s === "L" ? [`${axle}LO`, `${axle}LI`] : [`${axle}RI`, `${axle}RO`]) : [`${axle}${s}`];
          return (
            <div className={`flex gap-[3px] ${s === "L" ? "justify-end" : "justify-start"} ${dual ? "w-[43px]" : "w-5"}`}>
              {codes.map(wheel)}
            </div>
          );
        };
        return (
          <div key={v.id} className="min-w-0 rounded-2xl bg-zinc-50 px-2 py-3">
            <div className="mb-2 text-center text-xs font-medium text-zinc-500">{v.kind === "truck" ? "Фура" : "Причіп"} {v.plate}</div>
            <div className="mx-auto flex w-fit flex-col gap-3">
              {axles.map((n, i) => (
                <div key={i} className="flex items-center gap-1">
                  {side(n, i + 1, "L")}
                  <div className="relative flex h-11 w-8 items-center">
                    <span className="h-[3px] w-full rounded bg-zinc-400" />
                    <span className="absolute left-1/2 grid size-5 -translate-x-1/2 place-items-center rounded-full border border-zinc-300 bg-white text-[10px] font-semibold text-zinc-600">{i + 1}</span>
                  </div>
                  {side(n, i + 1, "R")}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Заміна кількох коліс. Адмін — ставить одразу; водій — надсилає на погодження.
 * Нові шини: фірма, розмір, рік; «нові» — пробіг 0, «б/у» — скільки вже пройшли.
 */
export function ReplaceWheelsForm({ units, tires, events, mode, back }: { units: Vehicle[]; tires: Tire[]; events: TireEvent[]; mode: "admin" | "driver"; back?: string }) {
  const driver = mode === "driver";
  const truck = units.find((u) => u.kind === "truck");
  return (
    <form action={driver ? driverReplaceWheels : replaceWheels} className="wheel-form space-y-3">
      {back && <input type="hidden" name="back" value={back} />}
      <div>
        <div className="mb-1.5 text-sm font-medium">1. Які колеса замінили</div>
        <WheelPicker units={units} tires={tires} events={events} />
        <p className="mt-1.5 flex items-baseline justify-between gap-2 text-xs text-zinc-500">
          <span>Натисніть на шини, щоб вибрати. Вибрані стають синіми.</span>
          <span className="wheel-count shrink-0 rounded-full bg-sky-50 px-2 py-0.5 text-sky-800">Вибрано: </span>
        </p>
      </div>

      <div className="space-y-2">
        <span className="text-sm font-medium">2. Що поставили</span>
        <div className="group/cond flex flex-wrap gap-2">
          {([["new", "Нові, пробіг 0"], ["used", "Б/у"]] as const).map(([k, label], i) => (
            <label key={k} className="cursor-pointer">
              <input type="radio" name="condition" value={k} defaultChecked={i === 0} className="peer sr-only" />
              <span className="chip px-3 py-2 peer-checked:bg-zinc-900 peer-checked:text-white">{label}</span>
            </label>
          ))}
          <input name="km_before" inputMode="numeric" placeholder="Скільки вже пройшли, км" className="field hidden basis-full group-has-[input[value=used]:checked]/cond:block" />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <input name="brand" required={driver} placeholder="Фірма, модель: Michelin X Multi" className="field sm:col-span-3" />
          <input name="size" placeholder="Розмір: 315/70 R22.5" className="field sm:col-span-2" />
          <input name="year" inputMode="numeric" placeholder="Рік, напр. 2025" className="field" />
        </div>
      </div>

      <div className="space-y-2">
        <span className="text-sm font-medium">3. Що зі старими</span>
        <div className="flex flex-wrap gap-2">
          {([["stock", "На склад"], ["repair", "У ремонт"], ["scrapped", "Викинули"]] as const).map(([k, label], i) => (
            <label key={k} className="cursor-pointer">
              <input type="radio" name="old_to" value={k} defaultChecked={i === 0} className="peer sr-only" />
              <span className="chip px-3 py-2 peer-checked:bg-zinc-900 peer-checked:text-white">{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {truck && <input name="odometer_km" inputMode="numeric" placeholder={`Пробіг фури${truck.odometer_km ? `: ${truck.odometer_km.toLocaleString("uk-UA")}` : ""}`} className="field" />}
        <input name="date" type="date" className="field" />
        {driver ? (
          <>
            <input name="note" placeholder="Де і чому міняли" className="field sm:col-span-2" />
            <div className="sm:col-span-2"><FileInput name="photo" label="Фото чека чи шин" accept="image/*" /></div>
          </>
        ) : (
          <>
            <input name="price" inputMode="decimal" placeholder="Ціна однієї шини, ₴" className="field" />
            <input name="supplier" placeholder="Де купили" className="field" />
          </>
        )}
      </div>

      <PendingButton className="btn w-full sm:w-auto">
        {driver ? <><Send className="size-4" /> Надіслати на погодження</> : <><Wrench className="size-4" /> Замінити вибрані</>}
      </PendingButton>
    </form>
  );
}
