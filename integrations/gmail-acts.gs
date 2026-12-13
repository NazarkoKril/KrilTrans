/**
 * KrilTrans: акти з Gmail → програма.
 *
 * Що робить: раз на годину шукає в пошті нові листи з актами (Excel),
 * надсилає кожен файл у програму і ставить на лист мітку «kriltrans-imported»,
 * щоб не надсилати вдруге. Програма сама знаходить фуру за номером,
 * перевіряє суми й ставку і зараховує дохід.
 *
 * Як встановити (5 хвилин, безкоштовно):
 * 1. Відкрийте https://script.google.com під тим Google-акаунтом, куди приходять акти.
 * 2. «Новий проєкт», вставте цей файл замість усього тексту.
 * 3. Заповніть APP_URL, SECRET і FROM нижче.
 * 4. Оберіть функцію setup і натисніть «Виконати». Google попросить дозвіл на пошту: дозвольте.
 *    setup один раз перевірить пошту і створить щогодинний запуск.
 * Журнал запусків: ліворуч «Виконання».
 */

const APP_URL = 'https://ВАША-АДРЕСА.vercel.app'; // адреса програми, без / в кінці
const SECRET = 'ВСТАВТЕ_IMPORT_SECRET';           // той самий рядок, що IMPORT_SECRET у Vercel
const FROM = 'ВКАЖІТЬ_АДРЕСУ_ВІДПРАВНИКА';         // напр. buh@neo-trans.ua (можна кілька через OR)
const LABEL = 'kriltrans-imported';

// Які листи шукати: від відправника, з вкладенням Excel або PDF, за останні 30 днів, ще не оброблені.
const QUERY = `from:(${FROM}) has:attachment (filename:xlsx OR filename:xls OR filename:pdf) newer_than:30d -label:${LABEL}`;

function importActs() {
  const label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  const threads = GmailApp.search(QUERY, 0, 30);
  for (const thread of threads) {
    let allOk = true;
    for (const message of thread.getMessages()) {
      const files = message.getAttachments().filter((a) => /\.(xlsx|xls|pdf)$/i.test(a.getName()));
      for (const file of files) {
        const res = UrlFetchApp.fetch(`${APP_URL}/api/import/act`, {
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: `Bearer ${SECRET}` },
          payload: JSON.stringify({
            messageId: message.getId(),
            subject: message.getSubject(),
            fileName: file.getName(),
            contentBase64: Utilities.base64Encode(file.getBytes()),
          }),
          muteHttpExceptions: true,
        });
        const code = res.getResponseCode();
        console.log(`${file.getName()}: ${code} ${res.getContentText().slice(0, 300)}`);
        if (code !== 200) allOk = false;
      }
    }
    // Мітку ставимо лише якщо всі файли прийнято, інакше наступного разу спробуємо знову.
    if (allOk) thread.addLabel(label);
  }
}

function setup() {
  for (const t of ScriptApp.getProjectTriggers()) {
    if (t.getHandlerFunction() === 'importActs') ScriptApp.deleteTrigger(t);
  }
  ScriptApp.newTrigger('importActs').timeBased().everyHours(1).create();
  importActs();
}
