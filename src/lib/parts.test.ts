import { describe, expect, it } from "vitest";
import { guessGroup } from "./parts";

describe("guessGroup", () => {
  it.each([
    ["Фільтр паливний MANN", "Фільтри"],
    ["Michelin X MultiWay 315/70 R22.5", "Шини"],
    ["Шина 385/65 R22.5", "Шини"],
    ["Hankook TL10+", "Шини"],
    ["Диск 22.5×9.00 Alcoa", "Диски"],
    ["Диск гальмівний Knorr", "Гальма"],
    ["Колодки гальмівні", "Гальма"],
    ["Патрубок інтеркулера", "Патрубки й шланги"],
    ["Гумовий патрубок радіатора", "Патрубки й шланги"],
    ["Шланг пневматичний 12 мм", "Патрубки й шланги"],
    ["Фара ліва DAF XF 106 (LED)", "Світло"],
    ["Ліхтар задній причепа Aspöck", "Світло"],
    ["Масло моторне Shell Rimula 10W-40", "Масла й рідини"],
    ["AdBlue 20 л", "Масла й рідини"],
    ["Амортизатор кабіни", "Підвіска"],
    ["Болти колісні M22", "Кріплення"],
    ["Акумулятор 225 Ah", "Електрика"],
    ["Дзеркало бокове", "Кузов і кабіна"],
    ["Щось незрозуміле", "Інше"],
  ])("%s → %s", (name, group) => expect(guessGroup(name)).toBe(group));
});

describe("обов'язковий мінімум", () => {
  it("закінчується, коли менше мінімуму; без мінімуму — ніколи", async () => {
    const { isLow, priceChange } = await import("./parts");
    expect(isLow({ qty: 1, min_qty: 2 })).toBe(true);
    expect(isLow({ qty: 2, min_qty: 2 })).toBe(false);
    expect(isLow({ qty: 0, min_qty: null })).toBe(false);
    expect(priceChange([{ price: 800 }, { price: 880 }])).toEqual({ prev: 800, last: 880, pct: 10 });
  });
});
