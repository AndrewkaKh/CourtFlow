// Разметка правой панели (на телефоне — нижней шторки) для каждого шага брони.
import { dayLong, dayShort, hh, plural, rub } from './format.js';
import { COURT_COLORS, courtKind } from './map.js';
import { ZONE_NAMES } from './store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
// Подвал сайта: на телефоне страница не прокручивается, поэтому он живёт в конце шторки (см. .foot-sheet в CSS).
const sheetFoot = `<footer class="foot foot-sheet"><span>Tennis.ru · Москва</span><nav class="foot-links" aria-label="Документы и контакты"><a href="/offer.html">Оферта</a><a href="/privacy.html">Политика ПД</a><a href="/contacts.html">Контакты</a></nav></footer>`;
const errorBox = (msg) => (msg ? `<p class="error" role="alert">${esc(msg)}</p>` : '');

// Рисованная заглушка вместо фото корта. Настоящие фото — в courts.json, поле photos.
function photoStub(c, i) {
  const col = COURT_COLORS[courtKind(c)], out = !c.indoor;
  const v = [[40, 120, 6, 154], [56, 142, 4, 128], [22, 104, 36, 160]][i];
  const yT = 48, yB = 110, t = 0.42, lp = (a, b) => a + (b - a) * t;
  const nl = lp(v[0], v[2]), nr = lp(v[1], v[3]), ny = yT + (yB - yT) * t;
  // Цвета сцены — токены --stub-* из css/tokens-local.css.
  const top = out ? 'var(--stub-sky)' : 'var(--stub-ceiling)', mid = out ? 'var(--stub-haze)' : 'var(--stub-wall)', fl = out ? 'var(--stub-asphalt)' : 'var(--floor)';
  const lights = out ? '' : [30, 80, 130].map((x) => `<ellipse cx="${x}" cy="12" rx="14" ry="3" style="fill:var(--stub-lamp)" opacity=".85"/>`).join('');
  const glass = c.type === 'padel' ? `<polyline points="${v[0]},${yT} ${v[0]},${yT - 14} ${v[1]},${yT - 14} ${v[1]},${yT}" style="fill:var(--stub-glass);stroke:var(--stub-glass-edge)"/>` : '';
  return `<svg viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="160" height="110" style="fill:${top}"/><rect y="26" width="160" height="84" style="fill:${mid}"/>${lights}<rect y="${yT - 6}" width="160" height="${116 - yT}" style="fill:${fl}"/><polygon points="${v[0]},${yT} ${v[1]},${yT} ${v[3]},${yB} ${v[2]},${yB}" style="fill:${col}"/><polygon points="${v[0] + 3},${yT + 2} ${v[1] - 3},${yT + 2} ${v[3] - 6},${yB - 2} ${v[2] + 6},${yB - 2}" fill="none" style="stroke:var(--court-line)" stroke-width="1"/><line x1="${nl}" y1="${ny}" x2="${nr}" y2="${ny}" style="stroke:var(--court-net)" stroke-width="1.6"/>${glass}</svg>`;
}

function photos(c, store) {
  if (c.photos && c.photos.length) {
    return c.photos.slice(0, 3).map((src) => `<div><img src="${esc(src)}" alt="${esc(store.name(c))}" loading="lazy" style="width:100%;height:100%;object-fit:cover"></div>`).join('');
  }
  return [0, 1, 2].map((i) => `<div>${photoStub(c, i)}</div>`).join('');
}

function soonList(S, store, visible) {
  const fromH = S.day === 0 ? store.nowHour + 1 : store.hours[0];
  const start = S.hour != null ? Math.max(S.hour, fromH) : fromH;
  const items = store.courts.filter(visible).map((c) => {
    const f = store.nextFree(c, S.day, 1, start)[0];
    return f && f[0] === S.day ? { c, h: f[1] } : null;
  }).filter(Boolean).sort((a, b) => a.h - b.h || store.price(a.c, S.day, a.h) - store.price(b.c, S.day, b.h)).slice(0, 6);
  if (!items.length) return `<div class="empty"><h3>Свободных кортов нет</h3><p>На ${dayLong(store.dates[S.day], S.day)} всё занято. Выберите другой день или другое время.</p></div>`;
  return `<ul class="soon rows">${items.map(({ c, h }) => `<li><button data-act="pick" data-id="${c.id}" data-day="${S.day}" data-hour="${h}">
    <i style="background:${COURT_COLORS[courtKind(c)]}"></i><span class="sn">${store.name(c)}</span><span class="sm">${store.meta(c).slice(0, 2).join(', ')}, ${rub(store.price(c, S.day, h))}</span><span class="stime">${hh(h)}</span></button></li>`).join('')}</ul>`;
}

// Статус оплаты — метка в цветах платформы: ждёт оплаты — жёлтая, идёт проверка — синяя, оплачено — зелёная.
const PAY_STATUS = { pay: ['warn', 'Ждёт оплаты'], waiting: ['live', 'Проверяем оплату'], done: ['ok', 'Оплачено'] };
const payTag = (step) => (PAY_STATUS[step] ? `<span class="tag ${PAY_STATUS[step][0]}">${PAY_STATUS[step][1]}</span>` : '');

function summary(c, S, store, amount) {
  return `<dl class="card"><dt>Корт</dt><dd>${store.name(c)}</dd><dt>Дата</dt><dd>${dayLong(store.dates[S.day], S.day)}</dd><dt>Время</dt><dd>${hh(S.slot)}–${hh(S.slot + 1)}</dd><dt>${S.step === 'done' ? 'Сумма' : 'К оплате'}</dt><dd>${rub(amount)}</dd>${PAY_STATUS[S.step] ? `<dt>Статус</dt><dd>${payTag(S.step)}</dd>` : ''}</dl>`;
}

// Доступность корта: подпись и цвет метки. Те же три состояния, что на карте.
export const STATE_TEXT = { free: 'Свободен', part: 'Частично', busy: 'Занят' };
const STATE_TAG = { free: 'ok', part: 'warn', busy: 'bad' };

/** Легенда карты. Когда выбрано время, «частично» не бывает: корт в этот час либо свободен, либо занят. */
function legend(S) {
  const item = (st, text) => `<span><i class="lg-i st-${st}"></i>${text}</span>`;
  return `<p class="lg">${item('free', 'Свободен')}${S.hour == null ? item('part', 'Частично') : ''}${item('busy', 'Занят')}</p>`;
}

/** Запасной вид: те же корты списком по корпусам, со свободным временем на выбранный день. */
export function renderList(S, store, { visible, stateOf }) {
  const groups = Object.entries(ZONE_NAMES).map(([z, zoneName]) => {
    const rows = store.courts.filter((c) => c.zone === z && visible(c))
      // Когда выбрано время, свободные корты идут первыми.
      .sort((a, b) => (S.hour != null ? (stateOf(a) === 'free' ? 0 : 1) - (stateOf(b) === 'free' ? 0 : 1) : 0) || a.type.localeCompare(b.type) || a.number - b.number)
      .map((c) => {
        const st = stateOf(c);
        let free = store.hours.filter((h) => store.status(c.id, S.day, h) === 'free');
        if (S.hour != null) free = free.includes(S.hour) ? [S.hour] : [];
        const chips = free.slice(0, 8).map((h) => `<button class="chip" data-act="pick" data-id="${c.id}" data-day="${S.day}" data-hour="${h}" aria-label="${store.name(c)}, ${hh(h)}">${hh(h)}</button>`).join('');
        return `<li class="crow${S.sel === c.id ? ' is-sel' : ''}">
          <button class="crow-main" data-act="pick-court" data-id="${c.id}"><i style="background:${COURT_COLORS[courtKind(c)]}"></i><span class="sn">${store.name(c)}</span><span class="tag ${STATE_TAG[st]}">${STATE_TEXT[st]}</span><span class="sm">${store.meta(c).slice(1).join(', ')}, от ${rub(store.minPrice(c))}</span></button>
          ${chips ? `<div class="crow-slots" role="group" aria-label="Свободное время">${chips}</div>` : ''}</li>`;
      });
    return rows.length ? `<h3>${zoneName}</h3><ul class="rows">${rows.join('')}</ul>` : '';
  }).join('');
  const when = dayLong(store.dates[S.day], S.day) + (S.hour != null ? ` в ${hh(S.hour)}` : '');
  return `<h2 class="sr">Корты списком, ${when}</h2>${groups || '<div class="empty"><h3>Кортов нет</h3><p>Смените вид спорта в фильтре.</p></div>'}`;
}

export function renderPanel(S, store, { visible, config, stateOf }) {
  if (S.loading) return `<div role="status"><span class="sr">Загружаем расписание</span><div class="skel" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>`;
  if (!S.sel) {
    let title = 'Выберите корт на карте';
    if (S.hour != null) {
      const n = store.courts.filter((c) => visible(c) && stateOf(c) === 'free').length;
      title = n ? `${plural(n, 'Свободен', 'Свободно', 'Свободно')} ${n} ${plural(n, 'корт', 'корта', 'кортов')} в ${hh(S.hour)}` : `В ${hh(S.hour)} всё занято`;
    }
    return `<div class="block peek"><h2>${title}</h2>${legend(S)}<p class="muted peek-hint">Нажмите на корт, чтобы увидеть фото, цену и свободное время.</p></div>${errorBox(S.error)}
      <div class="block"><h3>Ближайшие свободные, ${dayLong(store.dates[S.day], S.day)}</h3>${soonList(S, store, visible)}</div>${sheetFoot}`;
  }

  const c = store.byId[S.sel];
  const head = `<div class="ph"><div><h2>${store.name(c)}</h2><div class="tags">${store.meta(c).map((m) => `<span class="tag">${m}</span>`).join('')}</div></div>
    <button class="iconbtn" data-act="close" aria-label="Закрыть">✕</button></div>`;

  if (S.step === 'form') {
    return `${head}<form class="form" id="bookingForm" novalidate>
      <h2 class="step-title">Контакты</h2>
      ${summary(c, S, store, store.price(c, S.day, S.slot))}
      ${errorBox(S.error)}
      <div class="field"><label for="f-name">Имя</label><input id="f-name" name="name" autocomplete="name" required minlength="2" value="${esc(S.contact.name)}"></div>
      <div class="field"><label for="f-phone">Телефон</label><input id="f-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" required placeholder="+7 900 000-00-00" value="${esc(S.contact.phone)}">
        <span class="hint">Администратор позвонит, если что-то изменится</span></div>
      <div class="field"><label for="f-email">Почта, необязательно</label><input id="f-email" name="email" type="email" autocomplete="email" value="${esc(S.contact.email)}"></div>
      <label class="check"><input id="f-consent" name="consent" type="checkbox" ${S.contact.consent ? 'checked' : ''}><span>Согласен с <a href="/privacy.html" target="_blank">обработкой персональных данных</a> и <a href="/offer.html" target="_blank">офертой</a></span></label>
      <button class="btn primary wide" type="submit" ${S.busy ? 'disabled' : ''}>${S.busy ? '<span class="spin"></span>Резервируем слот' : 'Перейти к оплате'}</button>
      <button class="btn wide" type="button" data-act="back-pick">Изменить время</button>
    </form>`;
  }

  if (S.step === 'pay') {
    const b = S.booking;
    const yk = config.payment_mode === 'yookassa';
    return `${head}<div class="block"><h2 class="step-title">Оплата</h2>
      ${summary(c, S, store, b.amount)}
      <p class="info">Слот закреплён за вами ещё <span class="timer" id="holdTimer">${S.holdLeft || ''}</span>. ${yk
        ? 'Откроется тестовая страница ЮKassa, деньги не спишутся.'
        : 'Это тестовая оплата: деньги не спишутся, данные карты не нужны.'}</p>
      ${errorBox(S.error)}</div>
      <div class="block"><button class="btn primary wide" data-act="${yk ? 'yookassa' : 'mock-pay'}" ${S.busy ? 'disabled' : ''}>${S.busy ? '<span class="spin"></span>Проводим платёж' : yk ? 'Оплатить в ЮKassa' : 'Оплатить тестовой картой'}</button>
      <button class="btn wide" data-act="cancel" ${S.busy ? 'disabled' : ''}>Отменить и выбрать другое время</button></div>`;
  }

  if (S.step === 'waiting') {
    return `${head}<div class="block"><h2 class="step-title">Оплата</h2>${summary(c, S, store, S.booking.amount)}<p class="loading" role="status"><span class="spin"></span>Проверяем оплату в ЮKassa</p>${errorBox(S.error)}</div>`;
  }

  if (S.step === 'done') {
    return `${head}<div class="block" role="status"><div class="done-mark"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <h2>Корт забронирован</h2><p class="muted">Покажите номер брони на ресепшене. Слот уже занят на карте.</p>
      <dl class="card code"><dt>Номер брони</dt><dd>${esc(S.booking.code)}</dd></dl>
      ${summary(c, S, store, S.booking.amount)}</div>
      <div class="block"><button class="btn primary wide" data-act="again">Забронировать ещё</button></div>`;
  }

  // шаг pick: карточка корта и расписание
  const near = store.nextFree(c, 0, 3);
  const slots = store.hours.map((h) => {
    const s = store.status(c.id, S.day, h);
    return `<button class="slot" data-act="slot" data-hour="${h}" ${s !== 'free' ? 'disabled' : ''} aria-pressed="${S.slot === h}" aria-label="${hh(h)}, ${s === 'free' ? 'свободно' : s === 'past' ? 'прошло' : 'занято'}">${hh(h)}</button>`;
  }).join('');
  return `${head}${errorBox(S.error)}
    <div class="block"><div class="photos">${photos(c, store)}</div>
    ${c.photos && c.photos.length ? '' : '<p class="note">Иллюстрации-заглушки. Фото корта добавляются в data/courts.json.</p>'}</div>
    <div class="price"><b>от ${rub(store.minPrice(c))} за час</b>${store.peakNote(c) ? `<span>${store.peakNote(c)}</span>` : ''}</div>
    <div class="block near-block"><h3>Ближайшие свободные</h3><div class="near">${near.length ? near.map(([d, h]) => `<button class="chip" data-act="near" data-day="${d}" data-hour="${h}">${dayShort(store.dates[d], d)}, ${hh(h)}</button>`).join('') : '<span class="muted">На ближайшие дни всё занято</span>'}</div></div>
    <div class="block"><h3>Расписание на ${dayLong(store.dates[S.day], S.day)}</h3>
      <div class="dayrow">${store.dates.map((iso, d) => `<button class="chip" data-act="day" data-day="${d}" aria-pressed="${d === S.day}">${dayShort(iso, d)}</button>`).join('')}</div>
      <div class="slots">${slots}</div></div>
    <div class="cta">${S.slot != null
      ? `<div class="sum"><span>${dayShort(store.dates[S.day], S.day)}, ${hh(S.slot)}–${hh(S.slot + 1)}</span><b>${rub(store.price(c, S.day, S.slot))}</b></div><button class="btn primary wide" data-act="to-form">Забронировать</button>`
      : '<button class="btn primary wide" disabled>Выберите время</button>'}</div>`;
}
