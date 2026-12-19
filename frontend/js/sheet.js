// Нижняя шторка на телефоне. Три остановки: свёрнута, половина экрана, полный экран.
// Тянется за ручку; нажатие на ручку переключает остановку — это замена жесту для тех, кому тянуть неудобно.
// Высоты остановок задаёт CSS по атрибуту data-snap, здесь только выбор остановки и перетаскивание.

const ORDER = ['peek', 'half', 'full'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * @param {HTMLElement} el      шторка
 * @param {HTMLElement} handle  ручка внутри неё
 * @param {{onChange?: (snap: string) => void}} [o]
 */
export function createSheet(el, handle, { onChange } = {}) {
  const phone = matchMedia('(max-width: 820px)');
  let snap = 'peek', drag = null, skipClick = false;

  function apply() {
    el.dataset.snap = snap;
    handle.setAttribute('aria-expanded', String(snap !== 'peek'));
    handle.setAttribute('aria-label', snap === 'peek' ? 'Развернуть панель' : 'Свернуть панель');
  }
  function set(next) {
    if (!ORDER.includes(next) || next === snap) return;
    snap = next;
    apply();
    if (onChange) onChange(snap);
  }
  /** Высота остановки в пикселях — такая, какой её посчитал CSS. */
  function heightOf(name) {
    const inline = el.style.height;
    el.classList.add('measuring');
    el.style.height = '';
    el.dataset.snap = name;
    const h = el.getBoundingClientRect().height;
    el.dataset.snap = snap;
    el.style.height = inline;
    // Пересчитываем размеры до возврата анимации: иначе браузер плавно «схлопнет» шторку
    // с измеренной высоты, и на 0,2 с под пальцем окажется чужое содержимое.
    void el.offsetHeight;
    el.classList.remove('measuring');
    return h;
  }

  handle.addEventListener('pointerdown', (e) => {
    if (!phone.matches) return;
    try { handle.setPointerCapture(e.pointerId); } catch (_) { /* старые браузеры */ }
    drag = { y: e.clientY, t: performance.now(), h: el.getBoundingClientRect().height, moved: false, last: 0,
      hs: Object.fromEntries(ORDER.map((n) => [n, heightOf(n)])) };
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < 6) return;
    drag.moved = true;
    drag.last = clamp(drag.h - dy, drag.hs.peek, drag.hs.full);
    el.classList.add('dragging');
    el.style.height = drag.last + 'px';
  });
  const end = (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    el.classList.remove('dragging');
    el.style.height = '';
    if (!d.moved) return; // это нажатие, его обработает click
    skipClick = true;
    setTimeout(() => { skipClick = false; }, 80);
    const dy = e.clientY - d.y, fast = Math.abs(dy) / Math.max(1, performance.now() - d.t) > 0.5;
    // Медленное перетаскивание — на ближайшую остановку. Быстрый взмах — на первую остановку
    // по ходу движения от места, где палец отпустил шторку.
    let target = ORDER.reduce((best, n) => (Math.abs(d.hs[n] - d.last) < Math.abs(d.hs[best] - d.last) ? n : best), 'peek');
    if (fast) {
      const ahead = dy < 0 ? ORDER.filter((n) => d.hs[n] >= d.last - 1) : ORDER.filter((n) => d.hs[n] <= d.last + 1).reverse();
      if (ahead.length) target = ahead[0];
    }
    set(target);
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('click', () => {
    if (skipClick) return;
    set(snap === 'peek' ? 'half' : 'peek');
  });

  apply();
  return {
    set,
    get snap() { return snap; },
    get isPhone() { return phone.matches; },
    /** Сколько пикселей шторка занимает на остановке. */
    heightOf,
  };
}
