// Точка входа: состояние страницы и связка карты, фильтров и панели брони.
import { api } from './api.js';
import { goal, initMetrika } from './analytics.js';
import { dayLong, dayParts, hh, rub } from './format.js';
import { createMap, ZONE_FRAMES } from './map.js';
import { renderList, renderPanel, STATE_TEXT } from './panel.js';
import { createSheet } from './sheet.js';
import { createStore } from './store.js';

const $ = (id) => document.getElementById(id);
const panel = $('panel'), panelIn = $('panelIn'), daysEl = $('days'), countEl = $('count'), zonesEl = $('zones');
const zoneSel = $('zoneSel'), clist = $('clist'), timeDlg = $('timeDlg');

const S = {
  type: 'all', day: 0, hour: null,
  sel: null, slot: null, step: 'pick',
  booking: null, error: '', busy: false, loading: true, holdLeft: '',
  contact: loadContact(),
};
let store, map, config, sheet, holdTimer = null;
let listMode = false;

// ---------- контакты запоминаются в браузере, чтобы не вводить заново ----------
function loadContact() {
  try { return { name: '', phone: '', email: '', consent: false, ...JSON.parse(localStorage.getItem('cf-contact') || '{}') }; }
  catch (_) { return { name: '', phone: '', email: '', consent: false }; }
}
function saveContact() {
  try { localStorage.setItem('cf-contact', JSON.stringify({ ...S.contact, consent: false })); } catch (_) { /* приватный режим */ }
}

const visible = (c) => S.type === 'all' || c.type === S.type;

/** Доступность корта для карты и списка: в выбранный час — свободен или занят; без часа — по всему дню. */
function courtState(c) {
  if (S.hour != null) return store.status(c.id, S.day, S.hour) === 'free' ? 'free' : 'busy';
  const left = store.hours.map((h) => store.status(c.id, S.day, h)).filter((s) => s !== 'past');
  const free = left.filter((s) => s === 'free').length;
  return !free ? 'busy' : free === left.length ? 'free' : 'part';
}

// ---------- лента дат: затухание у краёв, выбранный день по центру ----------
function fadeEdges() {
  daysEl.classList.toggle('at-start', daysEl.scrollLeft <= 2);
  daysEl.classList.toggle('at-end', daysEl.scrollLeft + daysEl.clientWidth >= daysEl.scrollWidth - 2);
}
function centerDay(smooth = true) {
  const el = daysEl.querySelector('[aria-pressed="true"]');
  if (!el) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  daysEl.scrollTo({ left: el.offsetLeft - (daysEl.clientWidth - el.offsetWidth) / 2, behavior: smooth && !reduce ? 'smooth' : 'auto' });
}

/** Сколько пикселей карты закрывает шторка, раскрытая наполовину (на компьютере шторки нет). */
const coveredBySheet = () => (sheet.isPhone ? Math.max(0, sheet.heightOf('half') - sheet.heightOf('peek')) : 0);

// ---------- отрисовка ----------
function update() {
  const left = daysEl.scrollLeft;
  daysEl.innerHTML = store.dates.map((iso, d) => {
    const { wd, d: num } = dayParts(iso);
    return `<button class="date" data-day="${d}" aria-pressed="${d === S.day}" aria-label="${dayLong(iso, d)}"><span>${wd}</span><b>${num}</b></button>`;
  }).join('');
  daysEl.scrollLeft = left;
  fadeEdges();

  const timed = S.hour != null;
  $('timeBtn').setAttribute('aria-pressed', String(timed));
  $('timeLong').textContent = timed ? `Свободно в ${hh(S.hour)}` : 'Свободно в…';
  $('timeShort').textContent = timed ? hh(S.hour) : 'Время';
  $('stage').classList.toggle('timed', timed);

  map.paint({
    visible,
    selected: S.sel,
    stateOf: courtState,
    labelOf: (c, st) => `${store.name(c)}, ${store.meta(c)[0]}, ${STATE_TEXT[st].toLowerCase()}`,
  });

  const vis = store.courts.filter(visible);
  const iso = store.dates[S.day];
  if (S.hour != null) {
    const free = vis.filter((c) => store.status(c.id, S.day, S.hour) === 'free').length;
    countEl.innerHTML = `Свободно <b>${free}</b> из ${vis.length} кортов, ${dayLong(iso, S.day)} в ${hh(S.hour)}`;
  } else countEl.textContent = `${vis.length} кортов, ${dayLong(iso, S.day)}`;

  renderZones();
  renderSide();
  if (listMode) clist.innerHTML = renderList(S, store, { visible, stateOf: courtState });
}

function renderSide() {
  panelIn.innerHTML = renderPanel(S, store, { visible, config, stateOf: courtState });
}

function renderZones() {
  zonesEl.innerHTML = Object.entries(ZONE_FRAMES).map(([z, v]) => {
    let n = '';
    if (S.hour != null) {
      const list = store.courts.filter((c) => (z === 'all' || c.zone === z) && visible(c) && store.status(c.id, S.day, S.hour) === 'free');
      n = `<small>${list.length}</small>`;
    }
    return `<button class="chip" data-zone="${z}" aria-pressed="${map.zone === z}">${v.name}${n}</button>`;
  }).join('');
  // На телефоне те же зоны — выпадающим списком.
  zoneSel.innerHTML = Object.entries(ZONE_FRAMES).map(([z, v]) => `<option value="${z}">${v.name}</option>`).join('');
  zoneSel.value = map.zone;
}

// ---------- выбор времени «Свободно в…» ----------
function openTime() {
  $('timeDlgNote').textContent = `Покажем корты, свободные в это время, ${dayLong(store.dates[S.day], S.day)}.`;
  const from = S.day === 0 ? store.nowHour + 1 : store.hours[0];
  $('timeHours').innerHTML = `<button class="btn wide any" type="button" data-hour="" aria-pressed="${S.hour == null}">Любое время</button>`
    + store.hours.map((h) => `<button class="slot" type="button" data-hour="${h}" aria-pressed="${S.hour === h}" ${h < from ? 'disabled' : ''}>${hh(h)}</button>`).join('');
  timeDlg.showModal();
}
function setHour(h) {
  S.hour = h;
  if (S.sel && S.step === 'pick' && S.hour != null && store.status(S.sel, S.day, S.hour) === 'free') S.slot = S.hour;
  update();
}

// ---------- запасной вид «Списком» ----------
function setListMode(on) {
  listMode = on;
  $('stage').hidden = on;
  clist.hidden = !on;
  const b = $('listBtn');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Показать корты на карте' : 'Показать корты списком');
  b.title = on ? 'На карте' : 'Списком';
  if (on) { clist.innerHTML = renderList(S, store, { visible, stateOf: courtState }); clist.scrollTop = 0; }
  else {
    clist.innerHTML = '';
    if (S.sel) requestAnimationFrame(() => map.focusCourt(S.sel, sheet.snap === 'peek' ? 0 : coveredBySheet()));
  }
}

function tipHtml(c) {
  let st = '';
  if (S.hour != null) {
    const free = store.status(c.id, S.day, S.hour) === 'free';
    st = `<span class="st ${free ? 'free' : ''}">${free ? 'Свободен' : 'Занят'} в ${hh(S.hour)}</span>`;
  }
  return `<b>${store.name(c)}</b>${store.meta(c).slice(0, 2).join(', ')}<br>от ${rub(store.minPrice(c))} за час${st}`;
}

// ---------- данные ----------
async function refresh() {
  try {
    store.setAvailability(await api.availability(7));
    if (S.day >= store.dates.length) S.day = 0;
  } catch (e) {
    S.error = 'Не удалось обновить расписание. Проверьте, что сервер запущен.';
  }
}

// ---------- действия ----------
function select(id, day, hour) {
  const c = store.byId[id];
  if (!c) return;
  if (S.step === 'pay' || S.step === 'waiting') return; // не теряем оплату на середине
  S.sel = id; S.step = 'pick'; S.error = '';
  if (day != null) S.day = day;
  const want = hour != null ? hour : S.hour;
  S.slot = want != null && store.status(c.id, S.day, want) === 'free' ? want : null;
  map.hideTip();
  sheet.set('half');
  map.focusCourt(id, coveredBySheet());
  goal('court_open', { court: id });
  update();
  panelIn.scrollTop = 0;
}

function closeSel() {
  S.sel = null; S.slot = null; S.step = 'pick'; S.error = '';
  update();
}

function setDay(d) {
  S.day = d;
  if (S.slot != null && S.sel && store.status(S.sel, d, S.slot) !== 'free') S.slot = null;
  update();
  centerDay();
}

function startHoldTimer() {
  clearInterval(holdTimer);
  const until = new Date(S.booking.hold_until).getTime();
  const tick = async () => {
    const left = Math.max(0, Math.round((until - Date.now()) / 1000));
    S.holdLeft = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const el = $('holdTimer');
    if (el) el.textContent = S.holdLeft;
    if (left === 0 && S.step === 'pay') {
      clearInterval(holdTimer);
      S.step = 'pick'; S.slot = null; S.booking = null;
      S.error = 'Время на оплату истекло, слот освобождён. Выберите время заново.';
      await refresh(); update();
    }
  };
  tick();
  holdTimer = setInterval(tick, 1000);
}

async function submitForm(form) {
  const fd = new FormData(form);
  S.contact = { name: (fd.get('name') || '').trim(), phone: (fd.get('phone') || '').trim(), email: (fd.get('email') || '').trim(), consent: fd.get('consent') === 'on' };
  saveContact();
  if (S.contact.name.length < 2) { S.error = 'Укажите имя'; return renderSide(); }
  if (S.contact.phone.replace(/\D/g, '').length < 10) { S.error = 'Укажите телефон полностью, например +7 900 000-00-00'; return renderSide(); }
  if (!S.contact.consent) { S.error = 'Отметьте согласие на обработку персональных данных'; return renderSide(); }

  S.busy = true; S.error = ''; renderSide();
  goal('form_submit');
  try {
    S.booking = await api.createBooking({
      court_id: S.sel, date: store.dates[S.day], hour: S.slot,
      name: S.contact.name, phone: S.contact.phone, email: S.contact.email || null, consent: true,
    });
    store.markBusy(S.sel, S.day, S.slot);
    S.step = 'pay';
    startHoldTimer();
  } catch (e) {
    S.error = e.message;
    if (e.status === 409) { await refresh(); S.step = 'pick'; S.slot = null; }
  } finally {
    S.busy = false;
    update();
  }
}

async function mockPay() {
  S.busy = true; S.error = ''; renderSide();
  goal('payment_start', { mode: 'mock' });
  try {
    await new Promise((r) => setTimeout(r, 700)); // имитация похода в платёжную систему
    S.booking = await api.mockPay(S.booking.id);
    clearInterval(holdTimer);
    S.step = 'done';
    goal('booking_paid', { amount: S.booking.amount });
    await refresh();
  } catch (e) {
    S.error = e.message;
  } finally {
    S.busy = false;
    update();
  }
}

async function cancelBooking() {
  clearInterval(holdTimer);
  try { if (S.booking) await api.cancel(S.booking.id); } catch (_) { /* слот всё равно освободится по таймеру */ }
  S.booking = null; S.step = 'pick'; S.error = '';
  await refresh(); update();
}

// Возврат со страницы ЮKassa: /?booking=<id>
async function resumeFromPayment(id) {
  history.replaceState(null, '', location.pathname);
  S.step = 'waiting';
  for (let i = 0; i < 15; i++) {
    let b;
    try { b = await api.booking(id); } catch (e) { S.error = e.message; break; }
    const day = store.dates.indexOf(b.date);
    S.sel = b.court_id; S.day = day >= 0 ? day : 0; S.slot = b.hour; S.booking = b;
    sheet.set('full');
    if (b.status === 'paid') { S.step = 'done'; goal('booking_paid', { amount: b.amount }); await refresh(); break; }
    if (b.status !== 'pending') { S.step = 'pick'; S.slot = null; S.error = 'Оплата не прошла, слот освобождён. Попробуйте ещё раз.'; await refresh(); break; }
    update();
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (S.step === 'waiting') S.error = 'ЮKassa пока не подтвердила оплату. Обновите страницу через минуту.';
  update();
}

// ---------- события ----------
function bindEvents() {
  daysEl.addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) setDay(+b.dataset.day); });
  daysEl.addEventListener('scroll', fadeEdges, { passive: true });
  new ResizeObserver(fadeEdges).observe(daysEl);
  $('timeBtn').addEventListener('click', openTime);
  timeDlg.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hour]');
    if (b) { setHour(b.dataset.hour === '' ? null : +b.dataset.hour); timeDlg.close(); return; }
    // Нажатие на крестик или на затемнение вокруг окна закрывает его.
    if (e.target.closest('[data-close]') || e.target === timeDlg) timeDlg.close();
  });
  $('listBtn').addEventListener('click', () => setListMode(!listMode));
  clist.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'pick') select(b.dataset.id, +b.dataset.day, +b.dataset.hour);
    else select(b.dataset.id);
  });
  $('seg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    S.type = b.dataset.type;
    [...e.currentTarget.children].forEach((x) => x.setAttribute('aria-pressed', x === b));
    if (S.sel && S.step === 'pick' && !visible(store.byId[S.sel])) { S.sel = null; S.slot = null; }
    update();
  });
  zonesEl.addEventListener('click', (e) => { const b = e.target.closest('[data-zone]'); if (b) map.fitZone(b.dataset.zone); });
  zoneSel.addEventListener('change', () => { if (listMode) setListMode(false); map.fitZone(zoneSel.value); });
  $('zin').onclick = () => map.zoomBy(1.4);
  $('zout').onclick = () => map.zoomBy(1 / 1.4);
  $('t3d').onclick = (e) => {
    const on = map.toggleTilt();
    e.currentTarget.textContent = on ? '2D' : '3D';
    e.currentTarget.setAttribute('aria-label', on ? 'Показать план сверху' : 'Показать в перспективе');
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.sel && S.step === 'pick') closeSel(); });

  panel.addEventListener('submit', (e) => { if (e.target.id === 'bookingForm') { e.preventDefault(); submitForm(e.target); } });
  panel.addEventListener('input', (e) => {
    const f = e.target;
    if (f.name && f.name in S.contact) S.contact[f.name] = f.type === 'checkbox' ? f.checked : f.value;
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) {
      // Нажатие на свёрнутую шторку (не на кнопку в ней) раскрывает её.
      if (sheet.snap === 'peek' && !e.target.closest('button, a, input, label')) sheet.set('half');
      return;
    }
    const a = b.dataset.act;
    if (a === 'close') {
      if (S.step === 'pay') { cancelBooking().then(closeSel); return; }
      closeSel();
      sheet.set('peek');
      return;
    }
    if (a === 'pick') { select(b.dataset.id, +b.dataset.day, +b.dataset.hour); return; }
    if (a === 'day') { setDay(+b.dataset.day); return; }
    if (a === 'near') { S.day = +b.dataset.day; S.slot = +b.dataset.hour; update(); return; }
    if (a === 'slot') { const h = +b.dataset.hour; S.slot = S.slot === h ? null : h; if (S.slot != null) goal('slot_pick'); renderSide(); return; }
    if (a === 'to-form') { S.step = 'form'; S.error = ''; renderSide(); sheet.set('full'); panelIn.scrollTop = 0; return; }
    if (a === 'back-pick') { S.step = 'pick'; S.error = ''; renderSide(); return; }
    if (a === 'mock-pay') { mockPay(); return; }
    if (a === 'yookassa') { goal('payment_start', { mode: 'yookassa' }); location.href = S.booking.confirmation_url; return; }
    if (a === 'cancel') { cancelBooking(); return; }
    if (a === 'again') { S.step = 'pick'; S.slot = null; S.booking = null; update(); }
  });
}

// ---------- запуск ----------
async function main() {
  try {
    const [cfg, catalog] = await Promise.all([api.config(), api.courts()]);
    config = cfg;
    store = createStore(catalog);
    await refresh();
  } catch (e) {
    $('mapStatus').textContent = 'Сервер не отвечает. Запустите python run.py и обновите страницу.';
    panelIn.innerHTML = '<p class="error" role="alert">Не удалось загрузить данные клуба.</p>';
    return;
  }
  $('mapStatus').hidden = true;
  initMetrika(config.metrika_id);
  goal('map_open');

  const badge = $('modeBadge');
  // На узком телефоне подпись короче, чтобы шапка не становилась шире экрана.
  badge.innerHTML = `<span class="tb-long">${config.payment_mode === 'yookassa' ? 'Тестовый магазин ЮKassa' : 'Демо: оплата тестовая'}</span><span class="tb-short">Демо</span>`;
  badge.hidden = false;

  // Свёрнутая шторка всегда показывает свой заголовок, даже если до этого её листали.
  sheet = createSheet(panel, $('sheetHandle'), { onChange: (snap) => { if (snap === 'peek') panelIn.scrollTop = 0; } });
  map = createMap({
    svg: $('map'), stage: $('stage'), plane: $('plane'), tip: $('tip'),
    courts: store.courts,
    onSelect: (id) => select(id),
    tipHtml,
    label: (c) => `${store.name(c)}, ${store.meta(c)[0]}`,
    onZone: () => renderZones(),
  });
  // На телефоне кнопки масштаба стоят справа поверх карты: корпус вписывается левее них.
  map.setInsets({ right: map.compact ? 64 : 0 });
  $('t3d').textContent = map.tilt ? '2D' : '3D';
  $('t3d').setAttribute('aria-label', map.tilt ? 'Показать план сверху' : 'Показать в перспективе');
  bindEvents();
  S.loading = false;
  update();
  // Ссылка вида /#out открывает нужную зону клуба.
  function showLinkedZone() {
    const zone = location.hash.slice(1);
    map.fitZone(Object.hasOwn(ZONE_FRAMES, zone) ? zone : 'k1', false);
  }
  window.addEventListener('hashchange', showLinkedZone);
  requestAnimationFrame(() => { showLinkedZone(); centerDay(false); });

  const resumeId = new URLSearchParams(location.search).get('booking');
  if (resumeId) resumeFromPayment(resumeId);

  // Расписание меняется — подтягиваем свежее раз в минуту, пока человек выбирает.
  setInterval(async () => { if (S.step === 'pick') { await refresh(); update(); } }, 60000);
}

main();
