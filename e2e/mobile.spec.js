// Телефон: карта — главный экран. На каждой ширине ничего не налезает друг на друга и не уходит за край,
// страница не прокручивается, шторка не закрывает карту, корт выбирается пальцем.
import { expect, test } from '@playwright/test';

test.use({ hasTouch: true });

const SCREENS = [
  { w: 320, h: 640 },
  { w: 360, h: 740 },
  { w: 375, h: 667 },
  { w: 390, h: 844 },
  { w: 414, h: 896 },
  { w: 430, h: 932 },
  { w: 844, h: 390 }, // телефон боком
];

/**
 * Наложения: видимые части всех нажимаемых элементов (кнопки, чипы, поля, ссылки, кнопки карты)
 * не пересекаются и не выходят за край экрана. Элемент под другим слоем (например, под шторкой) не считается.
 */
function findOverlaps() {
  const visiblePart = (el) => {
    const r = el.getBoundingClientRect();
    let b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (!/(auto|scroll|hidden|clip)/.test(cs.overflowX + cs.overflowY)) continue;
      const q = p.getBoundingClientRect();
      b = { l: Math.max(b.l, q.left), t: Math.max(b.t, q.top), r: Math.min(b.r, q.right), b: Math.min(b.b, q.bottom) };
    }
    // Шторка на телефоне — отдельный слой: то, что под ней, обрезается по её верхнему краю.
    const sheet = document.getElementById('panel');
    if (sheet && getComputedStyle(sheet).position === 'fixed' && !sheet.contains(el) && !el.closest('dialog')) {
      b.b = Math.min(b.b, sheet.getBoundingClientRect().top);
    }
    return b.r - b.l > 4 && b.b - b.t > 4 ? b : null;
  };
  const name = (el) =>
    `${el.id ? '#' + el.id : el.className || el.tagName} «${(el.textContent || '').trim().slice(0, 12)}»`;
  const items = [...document.querySelectorAll('a, button, select, input, [role="button"]')]
    .filter((el) => !el.closest('svg') && el.getClientRects().length && !el.disabled)
    .map((el) => ({ el, b: visiblePart(el) }))
    .filter((x) => x.b)
    .filter(({ el, b }) => {
      const top = document.elementFromPoint((b.l + b.r) / 2, (b.t + b.b) / 2);
      return top && (top === el || el.contains(top) || (top.tagName === 'LABEL' && top.contains(el)));
    });
  const out = [];
  for (const { el, b } of items) {
    if (b.l < -0.5 || b.t < -0.5 || b.r > innerWidth + 0.5 || b.b > innerHeight + 0.5)
      out.push(`за краем экрана: ${name(el)}`);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i],
        c = items[j];
      if (a.el.contains(c.el) || c.el.contains(a.el)) continue;
      const w = Math.min(a.b.r, c.b.r) - Math.max(a.b.l, c.b.l);
      const h = Math.min(a.b.b, c.b.b) - Math.max(a.b.t, c.b.t);
      if (w > 1 && h > 1) out.push(`${name(a.el)} × ${name(c.el)}: ${Math.round(w)}×${Math.round(h)} px`);
    }
  }
  return out;
}

/** Нажимаемое меньше 44 px. Ссылки внутри предложения (согласие в форме) не считаем: нажимается вся строка. */
function findSmall() {
  return [...document.querySelectorAll('a, button, select, label.check')]
    .filter((el) => el.getClientRects().length && !el.closest('svg') && !el.matches('.check a'))
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width < 44 || r.height < 44)
    .map(({ el, r }) => `${el.id || el.className || el.tagName}: ${Math.round(r.width)}×${Math.round(r.height)}`);
}

/** Первый корт, середина которого видна и ничем не закрыта. */
function findCourt() {
  for (const g of document.querySelectorAll('.court:not(.off)')) {
    const r = g.querySelector('.top').getBoundingClientRect();
    const x = r.x + r.width / 2,
      y = r.y + r.height / 2;
    const top = document.elementFromPoint(x, y);
    if (top && top.closest('.court') === g) return { x, y, id: g.dataset.id };
  }
  return null;
}

for (const { w, h } of SCREENS) {
  const phone = w <= 820;
  const tag = `${w}x${h}`;

  test(`${tag}: карта, фильтры, шторка и список без наложений`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.locator('.court').first().waitFor();
    await page.waitForTimeout(500);
    const shot = (name) => page.screenshot({ path: `test-results/screens/mobile-${name}-${tag}.png` });
    const checkLayout = async (state) => {
      await page.waitForTimeout(350); // ждём конца анимации шторки и карты
      const page_ = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - innerWidth,
        tall: document.documentElement.scrollHeight - innerHeight,
      }));
      expect(page_.wide, `${state}: горизонтальной прокрутки страницы нет`).toBeLessThanOrEqual(0);
      expect(page_.tall, `${state}: страница не прокручивается, жесты достаются карте`).toBeLessThanOrEqual(0);
      expect(await page.evaluate(findOverlaps), `${state}: наложения`).toEqual([]);
      expect(await page.evaluate(findSmall), `${state}: нажимаемое меньше 44 px`).toEqual([]);
    };

    // ---- главный экран: карта ----
    await expect(page.locator('#stage')).toBeVisible();
    await checkLayout('карта');
    await shot('1-map');
    const m = await page.evaluate(() => {
      const stage = document.getElementById('stage').getBoundingClientRect();
      const sheet = document.getElementById('panel').getBoundingClientRect();
      const nums = [...document.querySelectorAll('.court:not(.off) .num')].map((t) => t.getBoundingClientRect().height);
      return {
        filters: document.querySelector('.filters').getBoundingClientRect().height,
        covered: Math.max(0, stage.bottom - Math.max(sheet.top, stage.top)) / stage.height,
        stage: stage.height,
        minNum: Math.min(...nums),
      };
    });
    expect(m.minNum, 'номера кортов читаются: не мельче 12 px').toBeGreaterThanOrEqual(12);
    if (phone) {
      expect(m.filters, 'панель фильтров не выше 110 px').toBeLessThanOrEqual(112);
      expect(m.covered, 'свёрнутая шторка закрывает не больше 15% карты').toBeLessThanOrEqual(0.15);
      expect(m.stage, 'карте остаётся не меньше трети экрана').toBeGreaterThanOrEqual(h / 3);
      await expect(page.locator('#panel')).toHaveAttribute('data-snap', 'peek');
    }

    // ---- переключатель вида спорта: сегменты равной ширины, какой бы ни был выбран ----
    for (const type of ['padel', 'tennis', 'all']) {
      await page.locator(`#seg [data-type="${type}"]`).tap();
      const widths = await page.evaluate(() =>
        [...document.querySelectorAll('#seg button')].map((b) => b.getBoundingClientRect().width),
      );
      expect(Math.max(...widths) - Math.min(...widths), `сегменты равны, выбран ${type}`).toBeLessThanOrEqual(0.5);
    }

    // ---- выбранная дата видна целиком ----
    await page.locator('#days .date').nth(1).tap();
    await expect(page.locator('#days .date').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#days .date').nth(1)).toBeInViewport({ ratio: 1 });

    // ---- «Свободно в…» открывает окно выбора времени ----
    await page.locator('#timeBtn').tap();
    await expect(page.locator('#timeDlg')).toBeVisible();
    await checkLayout('выбор времени');
    await shot('2-time');
    await page.locator('#timeDlg [data-hour="12"]').tap();
    await expect(page.locator('#timeDlg')).toBeHidden();
    await expect(page.locator('#timeBtn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#panel h2').first()).toHaveText(/Свобод(ен|но) \d+ корт|всё занято/);
    // В выбранный час корт либо свободен, либо занят.
    expect(await page.locator('.court.st-part').count()).toBe(0);
    await page.locator('#timeBtn').tap();
    await page.locator('#timeDlg [data-hour=""]').tap();
    await expect(page.locator('#timeBtn')).toHaveAttribute('aria-pressed', 'false');

    // ---- шторка: ручка раскрывает и сворачивает, тянется пальцем ----
    if (phone) {
      const handle = page.locator('#sheetHandle');
      await handle.tap();
      await expect(page.locator('#panel')).toHaveAttribute('data-snap', 'half');
      await checkLayout('шторка наполовину');
      const box = await handle.boundingBox();
      const x = box.x + box.width / 2,
        y = box.y + 12;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, 80, { steps: 6 });
      await page.mouse.up();
      await expect(page.locator('#panel')).toHaveAttribute('data-snap', 'full');
      await checkLayout('шторка на весь экран');
      const box2 = await handle.boundingBox();
      await page.mouse.move(x, box2.y + 12);
      await page.mouse.down();
      await page.mouse.move(x, h - 20, { steps: 6 });
      await page.mouse.up();
      await expect(page.locator('#panel')).toHaveAttribute('data-snap', 'peek');
    }

    // ---- корт выбирается пальцем, шторка раскрывается наполовину, корт остаётся виден ----
    const court = await page.evaluate(findCourt);
    expect(court, 'на карте есть корт, по которому можно попасть').not.toBeNull();
    await page.touchscreen.tap(court.x, court.y);
    await expect(page.locator(`.court[data-id="${court.id}"]`)).toHaveClass(/is-sel/);
    await checkLayout('корт выбран');
    await shot('3-court');
    if (phone) {
      await expect(page.locator('#panel')).toHaveAttribute('data-snap', 'half');
      const gap = await page.evaluate(() => {
        const c = document.querySelector('.court.is-sel .top').getBoundingClientRect();
        const s = document.getElementById('stage').getBoundingClientRect();
        return { above: document.getElementById('panel').getBoundingClientRect().top - c.bottom, below: c.top - s.top };
      });
      expect(gap.above, 'выбранный корт виден над шторкой').toBeGreaterThanOrEqual(0);
      expect(gap.below, 'выбранный корт не ушёл под фильтры').toBeGreaterThanOrEqual(0);
    }
    // Время выбирается чипом, главная кнопка одна и видна.
    await page.locator('#panel .slot:not([disabled])').first().tap();
    await expect(page.locator('#panel [data-act="to-form"]')).toBeInViewport();
    await expect(page.locator('#panel .btn.primary')).toHaveCount(1);
    await page.locator('#panel [data-act="close"]').tap();
    if (phone) await expect(page.locator('#panel')).toHaveAttribute('data-snap', 'peek');

    // ---- запасной вид «Списком» ----
    await page.locator('#listBtn').tap();
    await expect(page.locator('#clist')).toBeVisible();
    await expect(page.locator('#stage')).toBeHidden();
    await expect(page.locator('#clist h3').first()).toHaveText('Корпус 1');
    await checkLayout('список');
    await shot('4-list');
    const row = page.locator('#clist [data-act="pick-court"]').first();
    const id = await row.getAttribute('data-id');
    await row.tap();
    await expect(page.locator('#panel .ph h2')).toBeVisible();
    await checkLayout('список, корт выбран');
    // Возврат к карте: выбранный в списке корт подсвечен.
    await page.locator('#listBtn').tap();
    await expect(page.locator('#stage')).toBeVisible();
    await expect(page.locator(`.court[data-id="${id}"]`)).toHaveClass(/is-sel/);

    expect(errors, 'ошибки на странице').toEqual([]);
  });
}

test('обзор всего клуба: корпуса подписаны, нажатие на корпус приближает к нему', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.court').first().waitFor();
  await page.locator('#zoneSel').selectOption('all');
  await expect(page.locator('#map')).toHaveClass(/far/);
  const label = page.locator('.z-big', { hasText: 'Корпус 2' });
  await expect(label).toBeVisible();
  const b = await label.boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.locator('#zoneSel')).toHaveValue('k2');
  await expect(page.locator('#map')).not.toHaveClass(/far/);
});

test('двойное нажатие приближает карту', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.locator('.court').first().waitFor();
  await page.waitForTimeout(400);
  const width = () => page.evaluate(() => document.querySelector('.court .top').getBoundingClientRect().width);
  const before = await width();
  const s = await page.locator('#stage').boundingBox();
  // Пустое место карты в левом нижнем углу: одиночное нажатие там ничего не выбирает.
  const x = s.x + 30,
    y = s.y + s.height - 30;
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
  await expect.poll(width).toBeGreaterThan(before * 1.4);
});
