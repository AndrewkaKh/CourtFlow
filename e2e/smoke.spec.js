// Смоук: страницы открываются, в консоли нет ошибок, ничего не торчит за край экрана,
// бронь с тестовой оплатой проходит до конца. Скриншоты складываются в test-results/screens.
import { expect, test } from '@playwright/test';

const PAGES = [
  { name: 'home', path: '/', ready: '.court' },
  { name: 'admin', path: '/admin/', ready: 'main, form, body' },
  { name: 'offer', path: '/offer.html', ready: 'h1' },
  { name: 'privacy', path: '/privacy.html', ready: 'h1' },
  { name: 'contacts', path: '/contacts.html', ready: 'h1' },
];
const WIDTHS = [320, 360, 390, 1280];

/** Собирает ошибки консоли и необработанные исключения страницы. */
function watchErrors(page) {
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** Собирает адреса чужих серверов, к которым обратилась страница. */
function watchExternal(page) {
  const hosts = new Set();
  const own = new URL(test.info().project.use.baseURL).host;
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.host !== own) hosts.add(url.host);
  });
  return hosts;
}

const shot = (page, name) => page.screenshot({ path: `test-results/screens/${name}.png` });

test('/health отвечает ok', async ({ request }) => {
  const r = await request.get('/health');
  expect(r.status()).toBe(200);
  expect((await r.json()).status).toBe('ok');
});

for (const p of PAGES) {
  for (const width of WIDTHS) {
    test(`${p.name}, ${width} px: открывается, без ошибок и горизонтальной прокрутки`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 800 ? 700 : 800 });
      const errors = watchErrors(page);
      const external = watchExternal(page);
      const response = await page.goto(p.path, { waitUntil: 'networkidle' });
      expect(response.status()).toBe(200);
      await page.locator(p.ready).first().waitFor();
      await shot(page, `${p.name}-${width}`);

      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth, 'страница не шире экрана').toBeLessThanOrEqual(innerWidth);
      expect(errors, 'ошибки в консоли').toEqual([]);
      expect([...external], 'запросы к чужим серверам (шрифты и стили лежат на сайте)').toEqual([]);
    });
  }
}

test('бронь с тестовой оплатой проходит до номера брони', async ({ page, request }) => {
  const config = await (await request.get('/api/config')).json();
  test.skip(config.payment_mode !== 'mock', 'сценарий рассчитан на тестовую оплату (PAYMENT_PROVIDER=mock)');

  await page.setViewportSize({ width: 1280, height: 800 });
  const errors = watchErrors(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.court').first().waitFor();

  // Завтра: сегодня вечером свободных слотов может уже не быть.
  await page.locator('#days .date').nth(1).click();
  await page.locator('#panel [data-act="pick"]').first().click();
  if ((await page.locator('[data-act="to-form"]').count()) === 0) {
    await page.locator('.slot:not([disabled])').first().click();
  }
  await page.locator('[data-act="to-form"]').click();

  await page.fill('#f-name', 'Смоук Тест');
  await page.fill('#f-phone', '+7 900 000-00-00');
  await page.locator('#f-consent').check();
  await page.locator('#bookingForm button[type=submit]').click();

  await page.locator('[data-act="mock-pay"]').waitFor();
  await expect(page.locator('#holdTimer')).toHaveText(/^\d{1,2}:\d{2}$/);
  await expect(page.locator('#panel .tag.warn')).toHaveText('Ждёт оплаты');
  await shot(page, 'flow-pay-1280');
  await page.locator('[data-act="mock-pay"]').click();

  await page.locator('.done-mark').waitFor();
  await expect(page.locator('#panel')).toContainText('Корт забронирован');
  await expect(page.locator('#panel')).toContainText(/CF-\d{4}/);
  await expect(page.locator('#panel .tag.ok')).toHaveText('Оплачено');
  await shot(page, 'flow-done-1280');
  expect(errors, 'ошибки в консоли').toEqual([]);
});

// ---------- каркас: шапка, вкладки, подвал ----------

test('сообщение об ошибке — тост с role="alert", обычное — role="status"', async ({ page }) => {
  await page.goto('/');
  const roles = await page.evaluate(async () => {
    const { toast } = await import('/js/toast.js');
    const ok = toast('Сохранено');
    const okRole = ok.getAttribute('role');
    const bad = toast('Не получилось сохранить', { error: true });
    return {
      okRole,
      badRole: bad.getAttribute('role'),
      badClass: bad.className,
      shown: document.querySelectorAll('.toasts .toast').length,
    };
  });
  expect(roles).toEqual({ okRole: 'status', badRole: 'alert', badClass: 'toast error', shown: 1 });
  await expect(page.locator('.toast.error')).toBeVisible();
  await page.locator('.toast-x').click();
  await expect(page.locator('.toast')).toHaveCount(0);
});

test('кнопки, чипы и поля не ниже 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('#days .date');
  const low = await page.evaluate(() =>
    [...document.querySelectorAll('.btn, .chip, .iconbtn, .date, .seg button, .zonesel select, .field input, .slot')]
      .filter((el) => el.getClientRects().length && el.getBoundingClientRect().height < 44)
      .map((el) => `${el.className}: ${Math.round(el.getBoundingClientRect().height)}`),
  );
  expect(low).toEqual([]);
});

test('со страниц нет ссылок на другие сайты', async ({ page }) => {
  for (const path of ['/', '/offer.html', '/privacy.html', '/contacts.html']) {
    await page.goto(path, { waitUntil: 'networkidle' });
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('a[href]')]
        .map((a) => a.href)
        .filter((href) => new URL(href).origin !== location.origin),
    );
    expect(outside, `ссылки наружу на ${path}`).toEqual([]);
  }
});

test('на компьютере вкладки в шапке, нижнего меню нет', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('header.top .toptabs a[aria-current="page"]')).toHaveText('Корты');
  await expect(page.locator('.tabbar')).toHaveCount(0);
  await expect(page.locator('.app > .foot')).toBeVisible();
  await expect(page.locator('.app > .foot a')).toHaveText(['Оферта', 'Политика ПД', 'Контакты']);
});

test('на телефоне нижнего меню нет, подвал — в конце шторки', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.court').first().waitFor();
  // Раздел на сайте один, поэтому меню из одной вкладки не показываем.
  await expect(page.locator('.tabbar')).toHaveCount(0);
  await expect(page.locator('header.top .toptabs')).toBeHidden();
  await page.locator('#sheetHandle').click();
  await expect(page.locator('#panel')).toHaveAttribute('data-snap', 'half');
  await expect(page.locator('#panel .foot-sheet a')).toHaveText(['Оферта', 'Политика ПД', 'Контакты']);
});

test('страницы документов: до подвала можно докрутить, ссылки видны', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/offer.html', { waitUntil: 'networkidle' });
  await expect(page.locator('header.top .logo')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.page .foot-links a').first()).toBeInViewport();
});
