import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { parseReportHtml } = await import("./freetrack");

describe("parseReportHtml", () => {
  it("читає і таблиці, і div-рядки звіту FreeTrack", () => {
    const html = `<div class="FormReportTitle">Повідомлення від об'єкту</div>
      <div class="row"><span>Всього повідомлень <i>+</i></span><span>1992</span></div>
      <div class="row"><span>Відстань <a>+</a></span><span>526.46 км</span></div>
      <table><tr><td>Рухався</td><td>10год, 7хв, 55с.</td></tr>
      <tr><td>Стояв</td><td>4год, 28хв, 41с.</td></tr>
      <tr><td>Кількість зупинок</td><td>13</td></tr>
      <tr><td>Пального на початку</td><td>489.4</td></tr>
      <tr><td>Заправлено +</td><td>204.44</td></tr>
      <tr><td>Злито</td><td>0</td></tr>
      <tr><td>Витрати</td><td>29.09(l/km)<br>15.11(l/h)</td></tr></table>`;
    const m = Object.fromEntries(parseReportHtml(html));
    expect(m["Відстань"]).toBe("526.46 км");
    expect(m["Рухався"]).toBe("10год, 7хв, 55с.");
    expect(m["Кількість зупинок"]).toBe("13");
    expect(m["Заправлено"]).toBe("204.44");
    expect(m["Злито"]).toBe("0");
    expect(m["Витрати"]).toBe("29.09(l/km) 15.11(l/h)");
  });
});

import { reportError, reportSettings } from "./freetrack";
describe("звіт FreeTrack: налаштування і помилки", () => {
  it("бере налаштування пального зі сторінки", () => {
    const html = `<script>FreeTrack.PageData().setData({"reportsTabSettings":{"fuelSettingDefaults":{"timeForChangeState":5,"minRefuel":20,"useFilter":true,"off":false},"fuelSettingsFields":[{"name":"minRefuel"},{"name":"useFilter"},{"name":"off"}]}});\n</script>`;
    expect(reportSettings(html)).toEqual({ timeForChangeState: 5, minRefuel: 20, useFilter: "on" });
  });
  it("дістає текст помилки звіту", () => {
    const json = { data: { pageCommands: { 1: { type: "executePageCommands", data: { method: "ReportsTab().onGraphicalReportError", methodData: { 1: "Немає даних за період" } } } } } };
    expect(reportError(json)).toBe("Немає даних за період");
    expect(reportError({ data: {} })).toBeNull();
  });
});
