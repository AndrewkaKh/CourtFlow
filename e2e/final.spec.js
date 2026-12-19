// Итоговая проверка: каждый экран на ширинах 320, 360, 390 и 1280 px снимается в test-results/screens
// и проверяется на контраст текста (WCAG AA, правило color-contrast из axe-core). Светлая и тёмная тема.
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WIDTHS = [320, 360, 390, 1280];
const DOCS = [
  { name: 'offer', path: '/offer.html' },
  { name: 'privacy', path: '/privacy.html' },
  { name: 'contacts', path: '/contacts.html' },
  { name: 'admin', path: '/admin/' },
];
// Тёмную тему проверяем на телефоне и на компьютере, по одной ширине.
const RUNS = [
  ...WIDTHS.map((width) => ({ width, scheme: 'light' })),
  { width: 390, scheme: 'dark' },
  { width: 1280, scheme: 'dark' },
];

/** Снимает экран и возвращает найденные нарушения контраста. */
async function check(page, name) {
  // Ждём конца анимаций: полупрозрачный текст в середине анимации даёт ложные срабатывания.
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/screens/${name}.png` });
  const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${name}: ${n.target.join(' ')} — ${n.any[0]?.message ?? v.help}`),
  );
}

for (const { width, scheme } of RUNS) {
  const tag = `${width}${scheme === 'dark' ? '-dark' : ''}`;

  test(`экраны брони, ${width} px, ${scheme === 'dark' ? 'тёмная' : 'светлая'} тема: скриншоты и контраст`, async ({
    page,
    request,
  }) => {
    const config = await (await request.get('/api/config')).json();
    test.skip(config.payment_mode !== 'mock', 'сценарий рассчитан на тестовую оплату (PAYMENT_PROVIDER=mock)');
    test.setTimeout(90_000);

    const phone = width < 821;
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: phone ? 760 : 800 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('.court').first().waitFor();
    const bad = [];

    // Завтра: сегодня вечером свободных слотов может уже не быть.
    await page.locator('#days .date').nth(1).click();
    bad.push(...(await check(page, `1-home-${tag}`)));

    // Запасной вид «Списком» и окно выбора времени.
    await page.locator('#listBtn').click();
    bad.push(...(await check(page, `1b-list-${tag}`)));
    await page.locator('#listBtn').click();
    await page.locator('#timeBtn').click();
    bad.push(...(await check(page, `1c-time-${tag}`)));
    await page.locator('#timeDlg [data-close]').click();

    if (phone) {
      await page.locator('#sheetHandle').click();
      bad.push(...(await check(page, `2-list-${tag}`)));
    }

    await page.locator('#panel [data-act="pick"]').first().click();
    await expect(page.locator('[data-act="to-form"]')).toBeVisible();
    bad.push(...(await check(page, `3-court-${tag}`)));

    await page.locator('[data-act="to-form"]').click();
    await page.fill('#f-name', 'Итоговая Проверка');
    await page.fill('#f-phone', '123');
    await page.locator('#f-consent').check();
    await page.locator('#bookingForm button[type=submit]').click();
    await expect(page.locator('#panel .error')).toBeVisible();
    bad.push(...(await check(page, `4-form-error-${tag}`)));

    await page.fill('#f-phone', '+7 900 000-00-00');
    await page.locator('#bookingForm button[type=submit]').click();
    await page.locator('[data-act="mock-pay"]').waitFor();
    bad.push(...(await check(page, `5-pay-${tag}`)));

    await page.locator('[data-act="mock-pay"]').click();
    await page.locator('.done-mark').waitFor();
    bad.push(...(await check(page, `6-done-${tag}`)));

    expect(bad, 'текст с контрастом ниже WCAG AA').toEqual([]);
  });

  test(`документы и админка, ${width} px, ${scheme === 'dark' ? 'тёмная' : 'светлая'} тема: скриншоты и контраст`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: width < 821 ? 760 : 800 });
    const bad = [];
    for (const doc of DOCS) {
      await page.goto(doc.path, { waitUntil: 'networkidle' });
      bad.push(...(await check(page, `${doc.name}-${tag}`)));
    }
    expect(bad, 'текст с контрастом ниже WCAG AA').toEqual([]);
  });
}
