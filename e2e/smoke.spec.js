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
const WIDTHS = [320, 390, 1280];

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
  await page.locator('#days .chip').nth(1).click();
  await page.locator('[data-act="pick"]').first().click();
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
  await shot(page, 'flow-pay-1280');
  await page.locator('[data-act="mock-pay"]').click();

  await page.locator('.done-mark').waitFor();
  await expect(page.locator('#panel')).toContainText('Корт забронирован');
  await expect(page.locator('#panel')).toContainText(/CF-\d{4}/);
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
  await page.waitForSelector('#days .chip');
  const low = await page.evaluate(() =>
    [...document.querySelectorAll('.btn, .chip, .iconbtn, .field input, .slot')]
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

test('на компьютере вкладки в шапке, нижней панели нет', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('header.top .toptabs a[aria-current="page"]')).toHaveText('Корты');
  await expect(page.locator('.tabbar')).toBeHidden();
  await expect(page.locator('.app > .foot')).toBeVisible();
  await expect(page.locator('.app > .foot a')).toHaveText(['Оферта', 'Политика ПД', 'Контакты']);
});

test('на телефоне вкладки внизу; раскрытая шторка брони закрывает их', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.court').first().waitFor();
  const tabbar = page.locator('.tabbar');
  await expect(tabbar).toBeVisible();
  await expect(page.locator('header.top .toptabs')).toBeHidden();
  await expect(tabbar.locator('a[aria-current="page"]')).toHaveText('Корты');

  // Что находится в середине нижней панели: сама панель или шторка поверх неё.
  const onTop = () =>
    page.evaluate(() => {
      const r = document.querySelector('.tabbar').getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width / 4, r.top + r.height / 2);
      return el.closest('.tabbar') ? 'tabbar' : el.closest('#panel') ? 'panel' : 'other';
    });
  // Свёрнутая шторка стоит над панелью вкладок и не перекрывает её.
  expect(await onTop()).toBe('tabbar');
  const gap = await page.evaluate(
    () =>
      document.querySelector('.tabbar').getBoundingClientRect().top -
      document.getElementById('panel').getBoundingClientRect().bottom,
  );
  expect(Math.abs(gap)).toBeLessThanOrEqual(1);

  await page.locator('#panel .handle').click();
  await expect(page.locator('#panel')).not.toHaveClass(/collapsed/);
  await expect.poll(onTop).toBe('panel');
  // Подвал на телефоне — в конце шторки.
  await expect(page.locator('#panel .foot-sheet a')).toHaveText(['Оферта', 'Политика ПД', 'Контакты']);

  await page.locator('#panel .handle').click();
  await expect.poll(onTop).toBe('tabbar');
});

test('страницы документов: шапка, подвал и нижняя панель не закрывают текст', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/offer.html', { waitUntil: 'networkidle' });
  await expect(page.locator('header.top .logo')).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const clear = await page.evaluate(() => {
    const links = document.querySelector('.page .foot-links').getBoundingClientRect();
    return document.querySelector('.tabbar').getBoundingClientRect().top - links.bottom;
  });
  expect(clear, 'ссылки подвала видны над нижней панелью').toBeGreaterThanOrEqual(0);
});

for (const width of [390, 1280]) {
  test(`Обзор клуба и переход к кортам, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#all', { waitUntil: 'networkidle' });
    await expect(page.locator('[data-zone="all"]')).toHaveAttribute('aria-pressed', 'true');
    const map = page.locator('#map');
    await expect(map.getByText('Малая Летовская улица', { exact: true })).toHaveCount(2);
    await expect(map.getByText('Новомихайловское шоссе')).toBeInViewport();
    await expect(map.locator('.map-sign title')).toHaveCount(3);
    const callouts = map.locator('.facility-callouts text');
    await expect(callouts).toHaveCount(5);
    for (const name of ['Настольный теннис', 'Бассейн 25 м', 'Мини-теннис', 'Стенка', 'Тренажёрный зал']) {
      await expect(callouts.filter({ hasText: name })).toBeInViewport({ ratio: 0.99 });
    }
    const stops = map.locator('.bus-stop');
    await expect(stops).toHaveCount(2);
    for (const stop of [stops.first(), stops.last()]) {
      await expect(stop.locator('text')).toBeInViewport({ ratio: 0.99 });
    }
    await expect(map.locator('.court .side').first()).toBeHidden();
    await expect(page.locator('#plane')).toHaveCSS('transform', /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await shot(page, `club-${width}`);
    const tilt = page.locator('#t3d');
    await tilt.click();
    await expect(tilt).toHaveText('2D');
    await expect(map.locator('.court .side').first()).toBeVisible();
    await expect(page.locator('#plane')).toHaveCSS('transform', /^matrix3d/);
    await expect(stops.last()).toBeInViewport();
    await shot(page, `club-3d-${width}`);
    await tilt.click();
    await expect(tilt).toHaveText('3D');
    await expect(map.locator('.court .side').first()).toBeHidden();
    await page.locator('[data-zone="out"]').click();
    await expect(map.locator('[data-id="padel-28"] .top')).toHaveAttribute('y', '1992');
    await expect(map.locator('[data-id="padel-27"] .top')).toHaveAttribute('height', '172');
    await expect(map.locator('[data-id="padel-27"] .top')).toHaveAttribute('y', '2205');
    await expect(map.locator('.court.outdoor.c-padel')).toHaveCount(11);
    await shot(page, `outdoor-${width}`);
    await page.locator('[data-zone="k1"]').click();
    await expect(map.locator('.court').first()).toBeInViewport();
    await expect(map.locator('.facility-callouts')).toBeHidden();
    const labels = map.locator('.facility-label text');
    await expect(labels.filter({ hasText: 'Настольный теннис' })).toBeInViewport();
    await page.locator('[data-zone="k2"]').click();
    for (const name of [/Бассейн 25 м.*1 этаж/, /Мини-теннис.*у кафе.*2 этаж/, /Тренажёрный зал.*3 этаж/, /Стенка/]) {
      await expect(labels.filter({ hasText: name })).toBeInViewport();
    }
    await shot(page, `facilities-${width}`);
  });
}

test('Карта останавливается на границе и двигается обратно в 2D и 3D', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#all', { waitUntil: 'networkidle' });
  const map = page.locator('#map');
  const box = await page.locator('#stage').boundingBox();
  const drag = async (direction) => {
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + direction * box.height * 0.3);
    await page.mouse.up();
    return map.getAttribute('viewBox');
  };
  for (const mode of ['2D', '3D']) {
    if (mode === '3D') await page.locator('#t3d').click();
    const start = await map.getAttribute('viewBox');
    const edge = await drag(1);
    expect(edge).not.toEqual(start);
    expect(await drag(1)).toEqual(edge);
    expect(await drag(-1)).not.toEqual(edge);
  }
});
