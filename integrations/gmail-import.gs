/**
 * KrilTrans: листи з Gmail → програма.
 *
 * Раз на годину бере нові листи з вкладеннями (або від вказаних відправників)
 * і надсилає їх у програму разом з вкладеннями. Там:
 *  - акти замовника розносяться по фурах автоматично (без ШІ);
 *  - чеки, рахунки, накладні й таблиці читає ШІ: якщо в документі є номер машини,
 *    витрата записується до неї, інакше лист чекає у «Вхідних».
 * Оброблені листи отримують мітку «kriltrans-imported», щоб не надсилати їх удруге.
 *
 * Встановлення (5 хвилин, безкоштовно):
 * 1. https://script.google.com під акаунтом, куди приходять листи → «Новий проєкт».
 * 2. Вставте цей файл замість усього тексту, заповніть APP_URL і SECRET (FROM — за бажанням).
 * 3. Оберіть функцію setup → «Виконати» → дозвольте доступ до пошти.
 *    setup одразу перевірить пошту і створить щогодинний запуск.
 * Журнал: ліворуч «Виконання».
 */

const APP_URL = 'https://ВАША-АДРЕСА.vercel.app'; // адреса програми, без / в кінці
const SECRET = 'ВСТАВТЕ_IMPORT_SECRET';           // той самий рядок, що IMPORT_SECRET у Vercel
// Від кого брати листи. Порожньо — усі листи з вкладеннями.
// Приклад: 'buh@neo-trans.ua OR sto@example.com'
const FROM = '';
const LABEL = 'kriltrans-imported';
const MAX_MB = 20;

function buildQuery() {
  const who = FROM ? `from:(${FROM})` : 'has:attachment';
  return `in:inbox ${who} newer_than:14d -label:${LABEL}`;
}

function importMail() {
  const label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  const threads = GmailApp.search(buildQuery(), 0, 30);
  for (const thread of threads) {
    let allOk = true;
    for (const message of thread.getMessages()) {
      const attachments = message
        .getAttachments({ includeInlineImages: false })
        .filter((a) => a.getSize() < MAX_MB * 1024 * 1024)
        .map((a) => ({
          fileName: a.getName(),
          mimeType: a.getContentType(),
          contentBase64: Utilities.base64Encode(a.getBytes()),
        }));
      const res = UrlFetchApp.fetch(`${APP_URL}/api/import/mail`, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: `Bearer ${SECRET}` },
        payload: JSON.stringify({
          messageId: message.getId(),
          from: message.getFrom(),
          subject: message.getSubject(),
          date: message.getDate().toISOString(),
          body: message.getPlainBody().slice(0, 20000),
          attachments,
        }),
        muteHttpExceptions: true,
      });
      const code = res.getResponseCode();
      console.log(`${message.getSubject()}: ${code} ${res.getContentText().slice(0, 300)}`);
      if (code !== 200) allOk = false;
    }
    // Мітку ставимо лише якщо програма прийняла всі листи; інакше спробуємо наступного разу.
    if (allOk) thread.addLabel(label);
  }
}

function setup() {
  for (const t of ScriptApp.getProjectTriggers()) ScriptApp.deleteTrigger(t);
  ScriptApp.newTrigger('importMail').timeBased().everyHours(1).create();
  importMail();
}
