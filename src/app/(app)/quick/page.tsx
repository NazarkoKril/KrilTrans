import Link from "next/link";
import { WALLETS } from "@/components/forms";
import { addVehiclePhotos, createExpense, setOdometer } from "@/lib/actions";
import { loadAll } from "@/lib/data";
import { vehicleName } from "@/lib/domain";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import type { ExpenseCategory } from "@/lib/types";

const MODES = [
  { id: "expense", label: "Витрата", icon: "₴", hint: "сума, фура, чек" },
  { id: "km", label: "Пробіг", icon: "⏱", hint: "цифра з одометра" },
  { id: "photo", label: "Фото машини", icon: "📷", hint: "подряпина, вм'ятина, стан — у галерею машини" },
  { id: "file", label: "Рахунок", icon: "📄", hint: "PDF чи фото рахунку" },
] as const;

const QUICK_CATEGORIES: ExpenseCategory[] = ["parts", "repair", "tires", "tolls", "fines", "other"];

/** Швидке внесення з телефона: 3 кроки, великі кнопки. */
export default async function QuickPage({ searchParams }: PageProps<"/quick">) {
  const sp = await searchParams;
  const mode = MODES.find((m) => m.id === sp.m)?.id;
  const d = await loadAll();
  const preset = typeof sp.v === "string" ? sp.v : "";
  const trucksFirst = [...d.vehicles, ...d.trailers];

  const vehiclePicker = (name = "vehicle_id", required = true, units = trucksFirst) => (
    <div>
      <label className="label">Машина</label>
      <select name={name} required={required} defaultValue={preset} className="field py-3 text-base">
        <option value="" disabled={required}>— виберіть —</option>
        {units.map((v) => <option key={v.id} value={v.id}>{vehicleName(v)}{v.kind === "trailer" ? " (причіп)" : ""}</option>)}
      </select>
    </div>
  );

  return (
    <div className="mx-auto max-w-md">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Швидко внести</h1>
        {mode && <Link href="/quick" className="text-sm text-zinc-500 underline">інше</Link>}
      </div>

      <div className={`mb-5 grid gap-2 ${mode ? "grid-cols-4" : "grid-cols-2 gap-3"}`}>
        {MODES.map((m) => (
          <Link
            key={m.id}
            href={m.id === "file" ? "/inbox#upload" : `/quick?m=${m.id}${preset ? `&v=${preset}` : ""}`}
            className={`flex flex-col items-center text-center transition ${mode ? "gap-1 rounded-2xl p-3" : "gap-2 rounded-3xl p-6"} ${mode === m.id ? "bg-zinc-900 text-white" : "tile hover:bg-zinc-50"}`}
          >
            <span className={`leading-none ${mode ? "text-2xl" : "text-4xl"}`}>{m.icon}</span>
            <span className={mode ? "text-xs font-semibold" : "text-sm font-semibold"}>{m.label}</span>
          </Link>
        ))}
      </div>

      {!mode && <p className="text-center text-sm text-zinc-500">Виберіть, що внести. Займає до 10 секунд.</p>}

      {mode === "expense" && (
        <form action={createExpense} className="tile space-y-4 p-4">
          <input type="hidden" name="back" value="/quick?m=expense&ok=1" />
          {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ Записано. Можна вносити наступну.</p>}
          <div>
            <label className="label">Сума, ₴</label>
            <input name="amount" inputMode="decimal" required autoFocus placeholder="0" className="field py-3 text-center text-3xl font-semibold tabular-nums" />
          </div>
          {vehiclePicker("vehicle_id", false)}
          <fieldset>
            <legend className="label">За що</legend>
            <div className="flex flex-wrap gap-2">
              {QUICK_CATEGORIES.map((c, i) => (
                <label key={c} className="cursor-pointer">
                  <input type="radio" name="category" value={c} defaultChecked={i === 0} className="peer sr-only" />
                  <span className="chip px-3 py-2 text-sm peer-checked:bg-zinc-900 peer-checked:text-white">{EXPENSE_CATEGORY[c]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <input name="description" placeholder="Опис: фонарь, мийка, автономка…" className="field py-3" />
          <div>
            <label className="label">Фото чека</label>
            <input name="receipt" type="file" accept="image/*" capture="environment" className="field" />
          </div>
          <input name="wallet" list="wallets-q" placeholder="Звідки платили (необов'язково)" className="field" />
          <datalist id="wallets-q">{WALLETS.map((w) => <option key={w} value={w} />)}</datalist>
          <button className="btn w-full py-3 text-base">Записати</button>
        </form>
      )}

      {mode === "km" && (
        <form action={setOdometer} className="tile space-y-4 p-4">
          <input type="hidden" name="back" value="/quick?m=km&ok=1" />
          {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ Пробіг збережено.</p>}
          {vehiclePicker("vehicle_id", true, d.vehicles)}
          <div>
            <label className="label">Пробіг на одометрі, км</label>
            <input name="odometer_km" inputMode="numeric" required placeholder="452 300" className="field py-3 text-center text-3xl font-semibold tabular-nums" />
          </div>
          <div>
            <label className="label">Фото одометра (необов&apos;язково)</label>
            <input name="photo" type="file" accept="image/*" capture="environment" className="field" />
          </div>
          <button className="btn w-full py-3 text-base">Зберегти пробіг</button>
        </form>
      )}

      {mode === "photo" && (
        <form action={addVehiclePhotos} className="tile space-y-4 p-4">
          {vehiclePicker()}
          <input type="hidden" name="back" value={preset ? `/fleet/${preset}#gallery` : "/quick?m=photo&ok=1"} />
          {sp.ok && <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800">✓ Фото додано в галерею машини.</p>}
          <p className="text-xs text-zinc-500">Фото стану машини: подряпина, вм&apos;ятина, як виглядає після ремонту. Воно ляже в галерею фури чи причепа. Фото чека сюди не треба — чек додається у «Витрата» чи «Рахунок».</p>
          <div>
            <label className="label">Фото</label>
            <input name="photos" type="file" accept="image/*" multiple capture="environment" required className="field" />
          </div>
          <button className="btn w-full py-3 text-base">Додати в галерею</button>
        </form>
      )}
    </div>
  );
}
