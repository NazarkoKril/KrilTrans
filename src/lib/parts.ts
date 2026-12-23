/**
 * Групи складу — як у каталогах запчастин для вантажівок (двигун, фільтри, гальма, підвіска…),
 * плюс шини й диски. Група підставляється сама за назвою.
 */
export const PART_GROUPS = [
  { id: "Шини", words: ["шин", "покришк", "tyre", "tire", "michelin", "continental", "bridgestone", "goodyear", "hankook", "pirelli", "kormoran", "firestone", "dunlop", "sava", "aeolus", "linglong", "triangle", "kumho", "yokohama", "semperit", "barum", "matador", "falken", "petlas", "lassa", "otani", "hifly", "westlake", "doublestar", "ovation", "rosava", "росав"] },
  { id: "Гальма", words: ["гальм", "колодк", "гальмівн", "супорт", "barrel", "brake", "енергоакумулятор", "камера гальм", "knorr", "wabco"] },
  { id: "Диски", words: ["диск колес", "колісний диск", "диск ", "alcoa", "accuride", "maxion", "speedline", "диски"] },
  { id: "Фільтри", words: ["фільтр", "filter", "сепаратор", "mann", "fleetguard", "hengst", "donaldson", "mahle", "sakura", "wix"] },
  { id: "Масла й рідини", words: ["масл", "олив", "антифриз", "тосол", "adblue", "ад блю", "мочевин", "рідин", "мастил", "oil", "shell", "mobil", "castrol", "total", "liqui", "омивач"] },
  { id: "Патрубки й шланги", words: ["патрубок", "патрубк", "шланг", "трубк", "хомут", "рукав", "трубопровід"] },
  { id: "Світло", words: ["фар", "ліхтар", "лампа", "лампоч", "габарит", "поворот", "led", "світл", "прожектор", "катафот", "aspöck", "aspock", "hella"] },
  { id: "Електрика", words: ["акумулятор", "генератор", "стартер", "проводк", "реле", "запобіжник", "датчик", "роз'єм", "розєм", "розетк", "кабель", "блок керування", "сенсор"] },
  { id: "Підвіска", words: ["амортизатор", "ресор", "подушк", "пневмоподушк", "сайлентблок", "стабілізатор", "тяга", "реактивн", "шкворень", "підшипник ступ", "ступиц", "кульов", "наконечник"] },
  { id: "Пневмосистема", words: ["пневм", "компресор", "осушувач", "кран", "клапан", "ресивер", "вологовідділ"] },
  { id: "Двигун", words: ["двигун", "мотор", "форсунк", "турбін", "турбо", "ремінь", "ролик", "помп", "прокладк", "поршн", "клапанн", "свічк", "паливний насос", "тнвд", "інтеркулер", "радіатор", "вентилятор", "термостат"] },
  { id: "Трансмісія", words: ["зчеплен", "кпп", "коробк", "кардан", "редуктор", "хрестовин", "вижимн", "сцеплен"] },
  { id: "Кузов і кабіна", words: ["дзеркал", "бампер", "крило", "двері", "скло", "склоочисн", "двірник", "щітк", "кабін", "сидінн", "бризковик", "тент", "борт", "замок", "ручка"] },
  { id: "Кріплення", words: ["болт", "гайк", "шпильк", "шайб", "кріплен", "саморіз", "заклепк"] },
  { id: "Інше", words: [] },
] as const;

export type PartGroup = (typeof PART_GROUPS)[number]["id"];

const SIZE = /\b\d{3}\s*\/\s*\d{2}\s*(?:z?r|\/)\s*\d{2}(?:[.,]5)?\b/i;

/** Група за назвою: «Фільтр паливний MANN» → «Фільтри», «Michelin 315/70 R22.5» → «Шини». */
export function guessGroup(name: string | null | undefined): PartGroup {
  const n = ` ${(name ?? "").toLowerCase().replace(/ʼ|’/g, "'")} `;
  if (!n.trim()) return "Інше";
  // «гальмівний диск» — гальма, а не колісний диск; розмір 315/70 R22.5 — шина.
  if (/гальм|brake/.test(n)) return "Гальма";
  if (/диск/.test(n) && /\d{2}(?:[.,]5)?\s*[x×х]\s*\d/.test(n)) return "Диски";
  if (SIZE.test(n)) return "Шини";
  for (const g of PART_GROUPS) if (g.words.some((w) => n.includes(w))) return g.id;
  return "Інше";
}

/** Позиція, яка завжди має бути на складі. */
export interface RequiredItem {
  category: PartGroup;
  name: string;
  spec: string | null;
  min_qty: number;
  unit: string;
}

/**
 * Типовий мінімум для фур і причепів: стартовий список, який можна змінити під себе.
 * Додається на склад з кількістю 0, далі вписуєте, що є, фірму і ціну.
 */
export const DEFAULT_REQUIRED: RequiredItem[] = [
  { category: "Фільтри", name: "Фільтр", spec: "масляний", min_qty: 2, unit: "шт" },
  { category: "Фільтри", name: "Фільтр", spec: "паливний", min_qty: 2, unit: "шт" },
  { category: "Фільтри", name: "Фільтр", spec: "сепаратор палива", min_qty: 2, unit: "шт" },
  { category: "Фільтри", name: "Фільтр", spec: "повітряний", min_qty: 1, unit: "шт" },
  { category: "Фільтри", name: "Фільтр", spec: "салону", min_qty: 1, unit: "шт" },
  { category: "Фільтри", name: "Фільтр", spec: "осушувача повітря", min_qty: 1, unit: "шт" },
  { category: "Фільтри", name: "Фільтр", spec: "AdBlue", min_qty: 1, unit: "шт" },
  { category: "Масла й рідини", name: "Масло", spec: "моторне 10W-40", min_qty: 40, unit: "л" },
  { category: "Масла й рідини", name: "Масло", spec: "трансмісійне", min_qty: 10, unit: "л" },
  { category: "Масла й рідини", name: "Антифриз", spec: null, min_qty: 20, unit: "л" },
  { category: "Масла й рідини", name: "Омивач", spec: "зимовий", min_qty: 10, unit: "л" },
  { category: "Електрика", name: "Датчик", spec: "ABS", min_qty: 2, unit: "шт" },
  { category: "Електрика", name: "Датчик", spec: "NOx", min_qty: 1, unit: "шт" },
  { category: "Електрика", name: "Запобіжники", spec: "набір 24V", min_qty: 1, unit: "компл" },
  { category: "Світло", name: "Лампа", spec: "H7 24V", min_qty: 4, unit: "шт" },
  { category: "Світло", name: "Лампа", spec: "габаритна 24V", min_qty: 10, unit: "шт" },
  { category: "Світло", name: "Ліхтар задній", spec: "причепа", min_qty: 1, unit: "шт" },
  { category: "Гальма", name: "Колодки гальмівні", spec: "комплект на вісь", min_qty: 2, unit: "компл" },
  { category: "Двигун", name: "Ремінь", spec: "генератора", min_qty: 1, unit: "шт" },
  { category: "Пневмосистема", name: "Шланг пневматичний", spec: "12 мм", min_qty: 5, unit: "м" },
  { category: "Патрубки й шланги", name: "Хомути", spec: "набір", min_qty: 1, unit: "компл" },
  { category: "Кузов і кабіна", name: "Щітки склоочисника", spec: null, min_qty: 2, unit: "шт" },
  { category: "Кріплення", name: "Болти", spec: "колісні M22", min_qty: 10, unit: "шт" },
];

/** Запчастина закінчується: є мінімум, а залишок менший за нього. */
export const isLow = (p: { qty: number; min_qty?: number | null }) => p.min_qty != null && Number(p.min_qty) > 0 && Number(p.qty) < Number(p.min_qty);

/** «Фільтр паливний MANN: 1 з 2 шт» — для сповіщення. */
export function lowStockText(p: { name: string; spec?: string | null; brand?: string | null; qty: number; min_qty?: number | null; unit?: string | null }) {
  const title = [p.name, p.spec, p.brand].filter(Boolean).join(" ");
  return `${title}: ${Number(p.qty) === 0 ? "закінчилось" : `лишилось ${p.qty}`} (мінімум ${p.min_qty} ${p.unit ?? "шт"})`;
}

/** Як змінилась ціна з минулої покупки: «+12%» чи «−5%». */
export function priceChange(history: { price: number }[] | null | undefined) {
  const h = (history ?? []).filter((x) => x.price > 0);
  if (h.length < 2) return null;
  const [prev, last] = [h[h.length - 2].price, h[h.length - 1].price];
  return { prev, last, pct: Math.round(((last - prev) / prev) * 100) };
}
