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

// Единственный сайт, на который ведут ссылки, — турнирная платформа «Лига Padel» (лига-падел.рф).
const TOURNAMENTS = 'https://xn----7sbbjigpxh0b.xn--p1ai';

test('ссылки наружу ведут только на турнирную платформу', async ({ page }) => {
  for (const path of ['/', '/offer.html', '/privacy.html', '/contacts.html']) {
    await page.goto(path, { waitUntil: 'networkidle' });
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('a[href]')]
        .map((a) => a.href)
        .filter((href) => new URL(href).origin !== location.origin),
    );
    expect(outside.length, `ссылка на турниры на ${path}`).toBeGreaterThan(0);
    for (const href of outside) expect(new URL(href).origin, `ссылка наружу на ${path}`).toBe(TOURNAMENTS);
  }
});

test('на компьютере вкладки в шапке, нижнего меню нет', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('header.top .toptabs a[aria-current="page"]')).toHaveText('Корты');
  await expect(page.locator('header.top .toptabs a')).toHaveText(['Корты', 'Турниры']);
  await expect(page.locator('header.top .toptabs a').last()).toHaveAttribute('href', TOURNAMENTS + '/');
  await expect(page.locator('.tabbar')).toHaveCount(0);
  await expect(page.locator('.app > .foot')).toBeVisible();
  await expect(page.locator('.app > .foot a')).toHaveText(['Оферта', 'Политика ПД', 'Контакты']);
});

test('шапка с ссылкой на турниры помещается на узком телефоне', async ({ page }) => {
  for (const path of ['/', '/contacts.html']) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path, { waitUntil: 'networkidle' });
    const link = page.getByRole('link', { name: 'Турниры «Лига Padel»' });
    const box = await link.boundingBox();
    expect(box.width, 'нажимаемое не уже 44 px').toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width, 'ссылка не выходит за экран').toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});

test('на телефоне нижнего меню нет, подвал — в конце шторки', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.court').first().waitFor();
  // Раздел на сайте один, поэтому нижнего меню нет. В шапке — только ссылка на турниры.
  await expect(page.locator('.tabbar')).toHaveCount(0);
  await expect(page.locator('header.top .toptabs a[aria-current="page"]')).toBeHidden();
  const tournaments = page.getByRole('link', { name: 'Турниры «Лига Padel»' });
  await expect(tournaments).toBeVisible();
  await expect(tournaments).toHaveAttribute('href', TOURNAMENTS + '/');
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

// Окружение клуба на карте: дороги, парковка, остановки, подписи помещений.
for (const width of [390, 1280]) {
  test(`Обзор клуба и переход к кортам, ${width} px`, async ({ page }) => {
    const phone = width <= 820;
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#all', { waitUntil: 'networkidle' });
    // На телефоне зону выбирают в списке, на компьютере — чипами.
    const openZone = (zone) =>
      phone ? page.locator('#zoneSel').selectOption(zone) : page.locator(`#zones [data-zone="${zone}"]`).click();
    if (phone) await expect(page.locator('#zoneSel')).toHaveValue('all');
    else await expect(page.locator('#zones [data-zone="all"]')).toHaveAttribute('aria-pressed', 'true');

    const map = page.locator('#map');
    await expect(map).toHaveClass(/far/);
    await expect(map.getByText('Малая Летовская улица', { exact: true })).toHaveCount(2);
    await expect(map.getByText('Новомихайловское шоссе')).toBeVisible();
    await expect(map.locator('.map-sign title')).toHaveCount(3);
    await expect(map.locator('.bus-stop')).toHaveCount(2);
    const callouts = map.locator('.facility-callouts text');
    await expect(callouts).toHaveCount(5);
    for (const name of ['Настольный теннис', 'Бассейн 25 м', 'Мини-теннис', 'Стенка', 'Тренажёрный зал']) {
      await expect(callouts.filter({ hasText: name })).toBeVisible();
    }
    // Корпуса на общем плане подписаны крупно, номера кортов скрыты.
    await expect(map.locator('.z-big')).toHaveCount(3);
    await expect(map.locator('.z-big').first()).toBeVisible();
    await expect(map.locator('.court .bdg').first()).toBeHidden();
    await shot(page, `club-${width}`);

    // Боковая грань корта видна только в перспективе. На телефоне карта стартует видом сверху.
    const tilt = page.locator('#t3d');
    const side = map.locator('.court .side').first();
    if (phone) {
      await expect(side).toBeHidden();
      await tilt.click();
    }
    await expect(tilt).toHaveText('2D');
    await expect(side).toBeVisible();
    await expect(page.locator('#plane')).toHaveCSS('transform', /^matrix3d/);
    await tilt.click();
    await expect(tilt).toHaveText('3D');
    await expect(side).toBeHidden();

    await openZone('out');
    await expect(map.locator('[data-id="padel-28"] .top')).toHaveAttribute('y', '1992');
    await expect(map.locator('[data-id="padel-27"] .top')).toHaveAttribute('height', '172');
    await expect(map.locator('[data-id="padel-27"] .top')).toHaveAttribute('y', '2205');
    await expect(map.locator('.court.outdoor.c-padel')).toHaveCount(11);
    await shot(page, `outdoor-${width}`);

    await openZone('k1');
    await expect(map).not.toHaveClass(/far/);
    await expect(map.locator('.court').first()).toBeInViewport();
    await expect(map.locator('.facility-callouts')).toBeHidden();
    const labels = map.locator('.facility-label text');
    await expect(labels.filter({ hasText: 'Настольный теннис' })).toBeVisible();
    await openZone('k2');
    for (const name of [/Бассейн 25 м.*1 этаж/, /Мини-теннис.*у кафе.*2 этаж/, /Тренажёрный зал.*3 этаж/, /Стенка/]) {
      await expect(labels.filter({ hasText: name })).toBeVisible();
    }
    await shot(page, `facilities-${width}`);
  });
}
