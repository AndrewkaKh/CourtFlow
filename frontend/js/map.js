// Карта клуба: подложка по схеме кортов, корты поверх, перемещение, зум и наклон 2.5D.

import { signs, surroundings } from './surroundings.js';

const TILT = 36;
export const ZONE_FRAMES = {
  all: { name: 'Весь клуб', x: -610, y: 8, w: 3150, h: 3620 },
  k1: { name: 'Корпус 1', x: 70, y: 120, w: 970, h: 980 },
  k2: { name: 'Корпус 2', x: 60, y: 1310, w: 960, h: 600 },
  out: { name: 'Улица', x: 0, y: 1930, w: 1020, h: 600 },
};

export const courtKind = (c) => (c.type === 'padel' ? 'padel' : c.surface);
// Цвета покрытий — токены из css/tokens-local.css.
export const COURT_COLORS = { padel: 'var(--padel)', hard: 'var(--hard)', clay: 'var(--clay)' };

function courtLines(c) {
  const { x, y, w, h } = c.shape;
  const i = 4;
  let L = `<rect x="${x + i}" y="${y + i}" width="${w - 2 * i}" height="${h - 2 * i}"/>`;
  if (c.type === 'padel') {
    if (w >= h) {
      const mx = x + w / 2, s = w * 0.29, cy = y + h / 2;
      L += `<line x1="${mx - s}" y1="${y + i}" x2="${mx - s}" y2="${y + h - i}"/><line x1="${mx + s}" y1="${y + i}" x2="${mx + s}" y2="${y + h - i}"/><line x1="${mx - s}" y1="${cy}" x2="${mx + s}" y2="${cy}"/><line class="net" x1="${mx}" y1="${y + i}" x2="${mx}" y2="${y + h - i}"/>`;
    } else {
      const my = y + h / 2, s = h * 0.29, cx = x + w / 2;
      L += `<line x1="${x + i}" y1="${my - s}" x2="${x + w - i}" y2="${my - s}"/><line x1="${x + i}" y1="${my + s}" x2="${x + w - i}" y2="${my + s}"/><line x1="${cx}" y1="${my - s}" x2="${cx}" y2="${my + s}"/><line class="net" x1="${x + i}" y1="${my}" x2="${x + w - i}" y2="${my}"/>`;
    }
  } else {
    const sl = x + w * 0.14, sr = x + w * 0.86, my = y + h / 2, s = h * 0.27, cx = x + w / 2;
    L += `<line x1="${sl}" y1="${y + i}" x2="${sl}" y2="${y + h - i}"/><line x1="${sr}" y1="${y + i}" x2="${sr}" y2="${y + h - i}"/><line x1="${sl}" y1="${my - s}" x2="${sr}" y2="${my - s}"/><line x1="${sl}" y1="${my + s}" x2="${sr}" y2="${my + s}"/><line x1="${cx}" y1="${my - s}" x2="${cx}" y2="${my + s}"/><line class="net" x1="${x + i}" y1="${my}" x2="${x + w - i}" y2="${my}"/>`;
  }
  return L;
}

// Размер номера на корте: кружок радиуса r, который можно увеличить в cap раз и не вылезти за корт.
function badgeMeta(c) {
  const { x, y, w, h } = c.shape, side = Math.min(w, h);
  const r = Math.min(17, side * 0.27);
  return { r, font: r < 15 ? 12 : 15, cap: (side * 0.46) / r, bx: x + w / 2, by: y + h / 2 };
}

function courtSvg(c, label) {
  const { x, y, w, h } = c.shape;
  const m = badgeMeta(c);
  return `<g class="court c-${courtKind(c)} ${c.indoor ? 'indoor' : 'outdoor'}" data-id="${c.id}" tabindex="0" role="button" aria-label="${label}">
    <rect class="side" x="${x}" y="${y + 7}" width="${w}" height="${h}" rx="2"/>
    <g class="lift">
      <rect class="halo" x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${h + 10}" rx="6"/>
      <rect class="top" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>
      <g class="lines">${courtLines(c)}</g>
      <rect class="hatch" x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#court-hatch)"/>
      <g class="bdg" transform="translate(${m.bx} ${m.by})"><circle class="badge" r="${m.r}"/><text class="num" y="1" style="font-size:${m.font}px">${c.number}</text></g>
    </g></g>`;
}

// Край асфальта на аэрофото — y=2194. Переносим площадку и павильон
// вместе с кликабельными кортами. №28 отдельно, у парковки.
const outdoorShift = { x: -24, y: -57 };
function onPlan(court) {
  if (court.zone !== 'out') return court;
  if (court.id === 'padel-28') return { ...court, shape: { x: 42, y: 1992, w: 82, h: 164 } };
  const { x, y } = court.shape;
  return { ...court, shape: { ...court.shape, x: x + outdoorShift.x, y: y + outdoorShift.y } };
}

// На общем плане текст не поместится внутри небольших помещений.
// Точки остаются в пределах соответствующих площадок.
const facilityCallouts = `
<g class="facility-callouts">
  <path d="M706 1003L758 1041H1150L1225 1116H1520
    M171 1665H-110 M315 1834H40L-30 1904H-110
    M947 1773H1130L1240 1663H1520 M605 1830H1420"/>
  <circle cx="706" cy="1003" r="15"/>
  <circle cx="171" cy="1665" r="15"/>
  <circle cx="315" cy="1834" r="15"/>
  <circle cx="947" cy="1773" r="15"/>
  <circle cx="605" cy="1830" r="15"/>
  <text x="1550" y="1140">Настольный теннис</text>
  <text x="-136" y="1689" text-anchor="end">Бассейн 25 м</text>
  <text x="-136" y="1890" text-anchor="end">Мини-теннис<tspan x="-136" dy="76">у кафе</tspan></text>
  <text x="1550" y="1687">Стенка</text>
  <text x="1450" y="1854">Тренажёрный зал</text>
</g>`;

// Штриховка занятости корта. Своё имя: в окружении клуба есть штриховка разметки парковки.
const BACKGROUND = `<defs><pattern id="court-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="hatch-line" width="5" height="14"/></pattern></defs>` + surroundings + `
<text class="m-zone" x="95" y="150">Корпус 1</text>

<rect class="b-base" x="95" y="175" width="920" height="880"/>
<rect class="f-pad" x="100" y="192" width="178" height="345"/>
<rect class="f-floor" x="305" y="185" width="705" height="358"/>
<rect class="f-pad" x="100" y="598" width="178" height="338"/>
<rect class="f-floor" x="305" y="580" width="705" height="356"/>
<rect class="f-pad" x="378" y="944" width="212" height="76"/>
<rect class="f-pad" x="660" y="938" width="352" height="114"/>
<rect class="f-teal" x="668" y="978" width="76" height="50"/>
<path class="facility-lines" d="M679 987H733V1019H679Z M706 987V1019 M679 1003H733"/>
<g class="facility-label">
  <text x="747" y="966" textLength="150" lengthAdjust="spacingAndGlyphs">Настольный теннис</text>
  <text x="787" y="1010" class="floor-number">1 этаж</text>
</g>
<rect class="b-wall" x="95" y="175" width="920" height="880"/>
<text class="m-label" x="190" y="186">Падел</text>
<text class="m-label" x="657" y="180">Падел</text>
<text class="m-label" x="190" y="592">Падел</text>
<text class="m-label" x="657" y="575">Большой теннис</text>
<text class="m-label" x="484" y="940">Одиночный падел, 2 этаж</text>
<text class="m-label" x="920" y="934">Падел, 1 этаж</text>

<text class="m-zone" x="80" y="1335">Корпус 2</text>

<path class="b-base" d="M80 1365H995V1812H873V1880H634V1910H440V1880H205V1812H80Z"/>
<rect class="f-floor" x="85" y="1370" width="174" height="415"/>
<rect class="f-floor" x="265" y="1370" width="726" height="358"/>
<rect class="f-water" x="96" y="1556" width="150" height="218"/>
<path d="M96 1556q9-12 18 0t18 0 18 0 18 0 18 0 18 0 18 0 18 0" fill="none" style="stroke:var(--map-text-on-color)" stroke-width="3"/>
<path class="f-floor" d="M390 1750H865V1870H345V1798H390Z"/>
<rect class="f-teal" x="290" y="1798" width="50" height="72"/>
<path class="facility-lines" d="M300 1806H330V1862H300Z M300 1834H330 M300 1818H330 M300 1850H330 M315 1818V1850"/>
<rect class="f-pad" x="905" y="1742" width="84" height="62"/>
<g class="facility-label">
  <text x="171" y="1660" fill="var(--court-num)">Бассейн 25 м<tspan class="floor-number" x="171" dy="28">1 этаж</tspan></text>
  <text x="605" y="1806">Тренажёрный зал<tspan class="floor-number" x="605" dy="28">3 этаж</tspan></text>
  <text x="321" y="1754" fill="var(--ink)">Мини-теннис<tspan class="floor-number" x="321" dy="26">у кафе · 2 этаж</tspan></text>
  <text x="947" y="1781">Стенка</text>
</g>
<path class="b-wall" d="M80 1365H995V1812H873V1880H634V1910H440V1880H205V1812H80Z"/>
<text class="m-label" x="628" y="1360">Большой теннис, грунт</text>
<text class="m-label" x="169" y="1360">2 этаж</text>

<rect class="outdoor-site" x="30" y="1980" width="106" height="188" rx="5"/>
<path fill="var(--map-glazing)" d="M515 1906h42v8h-42ZM384 1051h60v8h-60Z"/>
<g transform="translate(${outdoorShift.x} ${outdoorShift.y})">
<rect x="365" y="2248" width="370" height="190" fill="var(--map-lot)"/>
<path class="outdoor-site" d="M84 2251H373V2431H724V2251H1014V2539H84Z" stroke-linejoin="round"/>
<rect class="b-base" x="398" y="2268" width="297" height="142"/>
<rect class="b-base" x="488" y="2250" width="117" height="20"/>
<rect class="b-wall" x="398" y="2268" width="297" height="142"/>
<path fill="var(--map-glazing)" d="M539 2248h42v8h-42Z"/>
<text class="m-label" x="546" y="2345">Открытые падел-корты</text>
</g>
${facilityCallouts}`;

// Самый мелкий текст на карте, в пикселях экрана.
const MIN_TEXT = 12;
const STATES = ['free', 'part', 'busy'];
// Ниже этого масштаба номера кортов были бы мельче 8 px: карта переходит в обзор с названиями корпусов.
const FAR_K = 8 / (15 * 1.7);

/**
 * @param {object} o
 * @param {Array} o.courts
 * @param {(id:string)=>void} o.onSelect
 * @param {(court:object)=>string} o.tipHtml
 * @param {(court:object)=>string} o.label
 * @param {(zone:string)=>void} o.onZone
 */
export function createMap({ svg, stage, plane, tip, courts, onSelect, tipHtml, label, onZone }) {
  // Крупные подписи корпусов для обзора всего клуба: нажатие на корпус приближает к нему.
  const zoneLabels = ['k1', 'k2', 'out'].map((z) => {
    const b = ZONE_FRAMES[z];
    return `<text class="z-big" x="${b.x + b.w / 2}" y="${b.y + b.h / 2}">${b.name}</text>`;
  }).join('');
  courts = courts.map(onPlan);
  svg.innerHTML = `<g class="site-plan">${BACKGROUND}<g class="signs"></g>${courts.map((c) => courtSvg(c, label(c))).join('')}</g>${zoneLabels}`;
  const plan = svg.querySelector('.site-plan');
  const markers = svg.querySelector('.signs');
  const els = {}, badges = {}, meta = {};
  svg.querySelectorAll('.court').forEach((g) => { els[g.dataset.id] = g; badges[g.dataset.id] = g.querySelector('.bdg'); });
  for (const c of courts) meta[c.id] = badgeMeta(c);
  const byId = Object.fromEntries(courts.map((c) => [c.id, c]));

  // Тесный экран: телефон в любой ориентации. Здесь важнее читаемые номера, чем корпус целиком.
  const mobile = () => innerWidth <= 820 || innerHeight <= 520;
  const V = { cx: 550, cy: 600, k: 0.6 };
  // На телефоне карта стартует видом сверху: номера не сплющены, по корту проще попасть.
  let d3 = !mobile();
  stage.style.setProperty('--tilt', d3 ? TILT + 'deg' : '0deg');
  // Боковая грань корта видна только в перспективе.
  stage.classList.toggle('is-3d', d3);
  let zone = 'k1';
  // Часть карты, занятая кнопками (справа) и шторкой (снизу): зона вписывается в оставшееся место.
  const inset = { right: 0, bottom: 0 };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cosT = () => (d3 ? Math.cos((TILT * Math.PI) / 180) : 1);
  const viewW = () => Math.max(120, stage.clientWidth - inset.right);
  const viewH = () => Math.max(120, stage.clientHeight - inset.bottom);
  const kFit = (z) => { const b = ZONE_FRAMES[z]; return Math.min(viewW() / b.w, viewH() / b.h) * (d3 ? 0.92 : 0.96); };
  /** Масштаб, при котором номера всех кортов зоны не мельче MIN_TEXT на экране. */
  const kRead = (z) => Math.max(...courts.filter((c) => c.zone === z).map((c) => MIN_TEXT / (meta[c.id].font * meta[c.id].cap)));
  const kMin = () => kFit('all') * 0.75;
  const kMax = () => Math.max(4, kFit('k1') * 4);
  const clampK = (k) => Math.min(kMax(), Math.max(kMin(), k));

  // Подписи и номера держат размер на экране: при отдалении растут в единицах чертежа.
  let labelK = 0, signsFar = null;
  function scaleLabels() {
    const k = V.k;
    labelK = k;
    // Общий план: подписи помещений выносятся за здания, знаки и названия улиц крупнее.
    plan.classList.toggle('compact', k < 0.25);
    if (signsFar !== k < FAR_K) { signsFar = k < FAR_K; markers.innerHTML = signs(signsFar); }
    // Номера были бы мельче 8 px — это обзор: вместо номеров показываем названия корпусов.
    svg.classList.toggle('far', k < FAR_K);
    svg.style.setProperty('--lbl', (Math.max(15, MIN_TEXT / k)).toFixed(1));
    svg.style.setProperty('--zlbl', (Math.max(30, 16 / k)).toFixed(1));
    svg.style.setProperty('--zbig', (22 / k).toFixed(1));
    for (const c of courts) {
      const m = meta[c.id], sc = Math.min(m.cap, Math.max(1, MIN_TEXT / (m.font * k)));
      badges[c.id].setAttribute('transform', `translate(${m.bx} ${m.by}) scale(${sc.toFixed(2)})`);
    }
  }

  function render() {
    const pw = plane.offsetWidth, ph = plane.offsetHeight;
    if (!pw || !ph) return;
    const vw = pw / V.k, vh = ph / V.k;
    svg.setAttribute('viewBox', `${V.cx - vw / 2} ${V.cy - vh / 2} ${vw} ${vh}`);
    if (Math.abs(V.k - labelK) > labelK * 0.02) scaleLabels();
  }

  let raf = null;
  function animateTo(cx, cy, k) {
    cancelAnimationFrame(raf);
    const s = { ...V }, t0 = performance.now(), dur = reduce ? 0 : 420;
    const step = (t) => {
      const p = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - p, 3);
      V.cx = s.cx + (cx - s.cx) * e; V.cy = s.cy + (cy - s.cy) * e; V.k = s.k * Math.pow(k / s.k, e);
      render();
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function fitZone(z, anim = true) {
    zone = z;
    const b = ZONE_FRAMES[z];
    let k = kFit(z);
    // Корпус никогда не открывается «обзором» без номеров; на тесном экране — сразу с читаемыми номерами.
    if (z !== 'all') k = Math.max(k, mobile() ? kRead(z) : FAR_K * 1.05);
    k = clampK(k);
    const vw = viewW() / k, vh = viewH() / (k * cosT());
    // Зона не помещается целиком — показываем её левый верхний угол, оттуда идёт нумерация.
    let cx = b.w <= vw ? b.x + b.w / 2 : b.x + vw / 2 - 14;
    let cy = b.h <= vh ? b.y + b.h / 2 + (d3 ? b.h * 0.04 : 0) : b.y + vh / 2 - 14;
    cx += inset.right / 2 / k;
    cy += inset.bottom / 2 / (k * cosT());
    if (anim) animateTo(cx, cy, k); else { V.cx = cx; V.cy = cy; V.k = k; render(); }
    onZone(z);
  }

  /** Показать корт. covered — сколько пикселей карты снизу закрыто шторкой: корт встаёт по центру свободной части. */
  function focusCourt(id, covered = 0) {
    const c = byId[id];
    if (!c) return;
    const { x, y, w, h } = c.shape;
    const k = clampK(Math.max(V.k, mobile() ? kRead(c.zone) : kFit(c.zone) * 1.15));
    animateTo(x + w / 2, y + h / 2 + covered / 2 / (k * cosT()), k);
  }

  function setTilt(on) {
    d3 = on;
    stage.classList.toggle('is-3d', on);
    stage.style.setProperty('--tilt', on ? TILT + 'deg' : '0deg');
  }

  // ---- ввод: перетаскивание, щипок, двойное нажатие, колесо, клавиатура ----
  const ptrs = new Map();
  let drag = null, pinch = null, moved = false, downCourt = null, lastTap = null;

  /** Точка экрана → координаты чертежа (точно в виде сверху, приближённо в перспективе). */
  function toWorld(px, py) {
    const r = stage.getBoundingClientRect();
    return { x: V.cx + (px - r.left - r.width / 2) / V.k, y: V.cy + (py - r.top - r.height / 2) / (V.k * cosT()) };
  }
  /** Приблизить так, чтобы точка под пальцем осталась на месте. */
  function zoomAt(px, py, f) {
    const r = stage.getBoundingClientRect(), p = toWorld(px, py), k = clampK(V.k * f);
    animateTo(p.x - (px - r.left - r.width / 2) / k, p.y - (py - r.top - r.height / 2) / (k * cosT()), k);
  }
  /** Корт под пальцем: сам корт или ближайший, если палец попал в его невидимое поле 44×44 px. */
  function courtAt(e) {
    const g = e.target.closest('.court');
    if (g) return g;
    if (e.pointerType === 'mouse') return null;
    const p = toWorld(e.clientX, e.clientY), half = 22 / V.k;
    let best = null, bd = Infinity;
    for (const c of courts) {
      if (els[c.id].classList.contains('off')) continue;
      const { x, y, w, h } = c.shape;
      const dx = Math.max(0, Math.abs(p.x - (x + w / 2)) - w / 2), dy = Math.max(0, Math.abs(p.y - (y + h / 2)) - h / 2);
      if (dx > Math.max(0, half - w / 2) || dy > Math.max(0, half - h / 2)) continue;
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = els[c.id]; }
    }
    return best;
  }
  const zoneAt = (p) => ['k1', 'k2', 'out'].find((z) => { const b = ZONE_FRAMES[z]; return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; });
  const unpress = () => { if (downCourt) downCourt.classList.remove('is-press'); };
  const mid = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.tools,.legend')) return;
    try { stage.setPointerCapture(e.pointerId); } catch (_) { /* старые браузеры */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      moved = false; downCourt = courtAt(e); drag = { x: e.clientX, y: e.clientY };
      if (downCourt) downCourt.classList.add('is-press');
    } else if (ptrs.size === 2) {
      const m = mid();
      cancelAnimationFrame(raf);
      pinch = { d: m.d, k: V.k, w: toWorld(m.x, m.y) }; drag = null; moved = true; unpress();
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        // Точка между пальцами остаётся под пальцами: щипок и приближает, и двигает карту.
        const m = mid(), r = stage.getBoundingClientRect();
        V.k = clampK((pinch.k * m.d) / pinch.d);
        V.cx = pinch.w.x - (m.x - r.left - r.width / 2) / V.k;
        V.cy = pinch.w.y - (m.y - r.top - r.height / 2) / (V.k * cosT());
        render();
      } else if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!moved && Math.hypot(dx, dy) > 6) { moved = true; stage.classList.add('dragging'); tip.hidden = true; cancelAnimationFrame(raf); unpress(); }
        if (moved) { V.cx -= dx / V.k; V.cy -= dy / (V.k * cosT()); drag = { x: e.clientX, y: e.clientY }; render(); }
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      const g = e.target.closest('.court');
      if (g) showTip(g, e); else tip.hidden = true;
    }
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0) {
      unpress();
      if (!moved && e.type === 'pointerup') {
        const now = performance.now();
        const dbl = lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 32;
        lastTap = dbl ? null : { t: now, x: e.clientX, y: e.clientY };
        if (dbl) zoomAt(e.clientX, e.clientY, 1.8);
        else if (svg.classList.contains('far')) { const z = zoneAt(toWorld(e.clientX, e.clientY)); if (z) fitZone(z); }
        else if (downCourt) onSelect(downCourt.dataset.id);
      }
      drag = null; downCourt = null; stage.classList.remove('dragging');
    }
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.hidden = true; });
  stage.addEventListener('wheel', (e) => {
    e.preventDefault(); cancelAnimationFrame(raf);
    const nk = clampK(V.k * Math.exp(-e.deltaY * 0.0016));
    if (!d3) {
      const r = plane.getBoundingClientRect(), px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
      const wx = V.cx + px / V.k, wy = V.cy + py / V.k;
      V.k = nk; V.cx = wx - px / V.k; V.cy = wy - py / V.k;
    } else V.k = nk;
    render();
  }, { passive: false });
  svg.addEventListener('keydown', (e) => {
    const g = e.target.closest('.court');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(g.dataset.id); }
  });

  function showTip(g, e) {
    const r = stage.getBoundingClientRect();
    tip.innerHTML = tipHtml(byId[g.dataset.id]);
    tip.style.left = Math.min(r.width - 120, Math.max(120, e.clientX - r.left)) + 'px';
    tip.style.top = Math.max(70, e.clientY - r.top) + 'px';
    tip.hidden = false;
  }

  /**
   * Обновить вид кортов: видимость по фильтру, выбранный, доступность.
   * stateOf(court) → 'free' | 'part' | 'busy'; labelOf(court, state) → подпись для экранного диктора.
   */
  function paint({ visible, selected, stateOf, labelOf }) {
    svg.classList.toggle('has-sel', !!selected);
    for (const c of courts) {
      const g = els[c.id], v = visible(c), st = stateOf(c);
      g.classList.toggle('off', !v);
      g.classList.toggle('is-sel', selected === c.id);
      g.setAttribute('tabindex', v ? '0' : '-1');
      for (const s of STATES) g.classList.toggle('st-' + s, st === s);
      g.setAttribute('aria-label', labelOf(c, st));
    }
  }

  new ResizeObserver(() => render()).observe(plane);

  return {
    paint,
    fitZone,
    focusCourt,
    zoomBy: (f) => animateTo(V.cx, V.cy, clampK(V.k * f)),
    toggleTilt: () => { setTilt(!d3); return d3; },
    setInsets: (v) => { Object.assign(inset, v); },
    get tilt() { return d3; },
    get compact() { return mobile(); },
    get zone() { return zone; },
    hideTip: () => { tip.hidden = true; },
  };
}
