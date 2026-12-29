import "server-only";
import { plateDigits } from "./integrations/freetrack";
import { getRole } from "./session";
import { baseStore, demoView, getServiceStore, getStore, MAIN_ORG, orgOf, supabaseConfigured } from "./store";

/**
 * Чи можна показати трекер із такими цифрами номера. null — усі. Наша фірма бачить
 * усі, крім фур партнерів, яких вирішили в себе не показувати. Партнер — лише свої,
 * для яких адмін дозволив GPS. Якщо такі самі цифри має чужа машина, партнерові не показуємо.
 */
export async function gpsFilter(): Promise<((digits: string | null) => boolean) | null> {
  const me = await getRole();
  const base = supabaseConfigured() && !(await demoView()) ? getServiceStore() : await baseStore();
  const everyone = (await base.all("vehicles")).filter((v) => v.kind === "truck" || me.org !== MAIN_ORG);
  if (me.org === MAIN_ORG) {
    const scope = me.role === "admin" ? me.gps : [me.org];
    const hidden = new Set(everyone.filter((v) => !scope.includes(orgOf(v))).map((v) => plateDigits(v.plate)));
    for (const v of everyone) if (scope.includes(orgOf(v))) hidden.delete(plateDigits(v.plate));
    return hidden.size ? (d) => !hidden.has(d) : null;
  }
  const mine = (await (await getStore()).all("vehicles")).filter((v) => v.kind === "truck" && v.gps_ok);
  const foreign = new Set(everyone.filter((v) => orgOf(v) !== me.org).map((v) => plateDigits(v.plate)));
  const ok = new Set(mine.map((v) => plateDigits(v.plate)).filter((d) => d !== null && !foreign.has(d)));
  return (d) => ok.has(d);
}
