// Карта клуба: подложка по схеме кортов, корты поверх, перемещение, зум и наклон 2.5D.

import { signs, surroundings } from './surroundings.js';

const TILT = 25;
const PERSPECTIVE = 1800;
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

function courtSvg(c, label) {
  const { x, y, w, h } = c.shape;
  const r = Math.min(17, Math.min(w, h) * 0.27), bx = x + w / 2, by = y + h / 2;
  return `<g class="court c-${courtKind(c)} ${c.indoor ? 'indoor' : 'outdoor'}" data-id="${c.id}" tabindex="0" role="button" aria-label="${label}">
    <rect class="side" x="${x}" y="${y + 7}" width="${w}" height="${h}" rx="2"/>
    <g class="lift">
      <rect class="halo" x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${h + 10}" rx="6"/>
      <rect class="top" x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>
      <g class="lines">${courtLines(c)}</g>
      <circle class="badge" cx="${bx}" cy="${by}" r="${r}"/>
      <text class="num" x="${bx}" y="${by + 1}" style="font-size:${r < 15 ? 12 : 15}px">${c.number}</text>
      <circle class="free-dot" cx="${x + w - 10}" cy="${y + 10}" r="6"/>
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

const BACKGROUND = surroundings + `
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

/**
 * @param {object} o
 * @param {Array} o.courts
 * @param {(id:string)=>void} o.onSelect
 * @param {(court:object)=>string} o.tipHtml
 * @param {(court:object)=>string} o.label
 * @param {(zone:string)=>void} o.onZone
 */
export function createMap({ svg, stage, plane, tip, courts, onSelect, tipHtml, label, onZone }) {
  courts = courts.map(onPlan);
  svg.innerHTML = `<g class="site-plan">${BACKGROUND}<g class="signs"></g>${courts.map((c) => courtSvg(c, label(c))).join('')}</g>`;
  const plan = svg.querySelector('.site-plan');
  const markers = svg.querySelector('.signs');
  stage.style.setProperty('--map-perspective', PERSPECTIVE + 'px');
  const els = {};
  svg.querySelectorAll('.court').forEach((g) => { els[g.dataset.id] = g; });
  const byId = Object.fromEntries(courts.map((c) => [c.id, c]));

  const V = { cx: 550, cy: 600, k: 0.6 };
  let d3 = false;
  let zone = 'k1';
  let framed = false;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tiltRadians = (TILT * Math.PI) / 180;
  const sinTilt = Math.sin(tiltRadians);
  const cosTilt = Math.cos(tiltRadians);
  // На телефоне нижнюю часть карты закрывают шторка и панель вкладок.
  function overviewInsets() {
    const top = stage.querySelector('.zones').offsetHeight + 14;
    const bottom = innerWidth <= 820
      ? 132 + document.querySelector('.tabbar').offsetHeight
      : (stage.clientWidth >= 740 ? 12 : stage.querySelector('.legend').offsetHeight + 16);
    return { top, bottom };
  }

  // Обратная проекция краёв кадра на плоскость карты. У наклонённой
  // карты ближняя и дальняя границы находятся на разном расстоянии.
  function planeY(y) {
    if (!d3) return y;
    return y / (cosTilt + y * sinTilt / PERSPECTIVE);
  }

  function pointerOnPlane(x, y) {
    const rect = stage.getBoundingClientRect();
    const py = planeY(y - rect.top - rect.height / 2);
    const px = x - rect.left - rect.width / 2;
    return { x: d3 ? px * (1 - py * sinTilt / PERSPECTIVE) : px, y: py };
  }

  function viewport(z) {
    const b = ZONE_FRAMES[z];
    const half = stage.clientHeight / 2;
    const inset = z === 'all' ? overviewInsets() : { top: 0, bottom: 0 };
    const top = planeY(inset.top - half);
    const bottom = planeY(half - inset.bottom);
    const margin = z === 'all' ? 0.995 : 0.94;
    const width = stage.clientWidth * (d3 ? 0.93 : 1);
    const k = Math.min(width / b.w, Math.max(100, bottom - top) / b.h) * margin;
    return { k, top, bottom, offset: (top + bottom) / 2 };
  }
  const kFit = (z) => viewport(z).k;
  // Видимая часть сцены меньше SVG: по краям плоскости есть запас
  // под наклон, а снизу на телефоне карту закрывает панель.
  function viewLimits() {
    const { top, bottom, k } = viewport('all');
    const halfWidth = stage.clientWidth / 2 * (d3 ? 1 - top * sinTilt / PERSPECTIVE : 1);
    return { halfWidth, top, bottom, minZoom: k, maxZoom: Math.max(4, kFit('k1') * 4) };
  }
  let limits = viewLimits();
  const clampK = (k) => Math.min(limits.maxZoom, Math.max(limits.minZoom, k));

  // Оставляем над клубом место под короткий проезд. Когда вся карта
  // умещается по одной оси, фиксируем эту ось на центре общего плана.
  function constrainView() {
    const { x, y, w, h } = ZONE_FRAMES.all;
    const { halfWidth, top, bottom } = limits;
    V.k = clampK(V.k);
    const midX = x + w / 2;
    const midY = y + h / 2 - (top + bottom) / (2 * V.k);
    const travelX = Math.max(0, w / 2 - halfWidth / V.k);
    const travelY = h / 2 - (bottom - top) / (2 * V.k);
    const minY = midY - Math.max(0, travelY + 355);
    const maxY = midY + Math.max(0, travelY + 100);
    V.cx = Math.min(midX + travelX, Math.max(midX - travelX, V.cx));
    V.cy = Math.min(maxY, Math.max(minY, V.cy));
  }

  function render() {
    const pw = plane.offsetWidth, ph = plane.offsetHeight;
    if (!pw || !ph) return;
    constrainView();
    plan.classList.toggle('compact', V.k < 0.25);
    plan.classList.toggle('show-numbers', V.k > 0.45);
    const vw = pw / V.k, vh = ph / V.k;
    svg.setAttribute('viewBox', `${V.cx - vw / 2} ${V.cy - vh / 2} ${vw} ${vh}`);
  }

  let raf = null;
  function animateTo(cx, cy, k) {
    cancelAnimationFrame(raf);
    const s = { ...V }, t0 = performance.now(), dur = reduce ? 0 : 520;
    const step = (t) => {
      const p = dur ? Math.min(1, (t - t0) / dur) : 1, e = 1 - Math.pow(1 - p, 3);
      V.cx = s.cx + (cx - s.cx) * e; V.cy = s.cy + (cy - s.cy) * e; V.k = s.k * Math.pow(k / s.k, e);
      render();
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function fitZone(z, anim = true) {
    cancelAnimationFrame(raf);
    zone = z;
    framed = true;
    const overview = z === 'all';
    plan.classList.toggle('overview', overview);
    stage.classList.toggle('club-overview', overview);
    limits = viewLimits();
    markers.innerHTML = signs(overview);
    const b = ZONE_FRAMES[z];
    const { k, offset } = viewport(z);
    const cy = b.y + b.h / 2 - offset / k;
    if (anim) animateTo(b.x + b.w / 2, cy, k); else { V.cx = b.x + b.w / 2; V.cy = cy; V.k = k; render(); }
    onZone(z);
  }

  function focusCourt(id) {
    const c = byId[id];
    if (!c) return;
    if (zone === 'all') fitZone(c.zone, false);
    framed = false;
    const { x, y, w, h } = c.shape;
    const k = clampK(Math.max(V.k, kFit(c.zone) * 1.15));
    const mobile = innerWidth <= 820;
    const centerY = y + h / 2;
    animateTo(x + w / 2, centerY + (mobile ? h * 0.9 + 90 / k : 0), k);
  }

  function setTilt(on) {
    d3 = on;
    stage.classList.toggle('is-3d', on);
    stage.style.setProperty('--tilt', on ? TILT + 'deg' : '0deg');
    reframe();
  }

  // ---- ввод: перетаскивание, щипок, колесо, клавиатура ----
  const ptrs = new Map();
  let drag = null, pinch = null, moved = false, downCourt = null;

  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.zones,.tools,.legend')) return;
    try { stage.setPointerCapture(e.pointerId); } catch (_) { /* старые браузеры */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { moved = false; downCourt = e.target.closest('.court'); drag = { x: e.clientX, y: e.clientY }; }
    else if (ptrs.size === 2) {
      cancelAnimationFrame(raf);
      const [a, b] = [...ptrs.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: V.k };
      drag = null; moved = true;
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        framed = false;
        V.k = clampK((pinch.k * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.d); render();
      } else if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!moved && Math.hypot(dx, dy) > 6) { moved = true; stage.classList.add('dragging'); tip.hidden = true; cancelAnimationFrame(raf); }
        if (moved) {
          framed = false;
          const from = pointerOnPlane(drag.x, drag.y);
          const to = pointerOnPlane(e.clientX, e.clientY);
          V.cx += (from.x - to.x) / V.k;
          V.cy += (from.y - to.y) / V.k;
          drag = { x: e.clientX, y: e.clientY };
          render();
        }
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
      if (!moved && downCourt && e.type === 'pointerup') onSelect(downCourt.dataset.id);
      drag = null; downCourt = null; stage.classList.remove('dragging');
    }
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.hidden = true; });
  stage.addEventListener('wheel', (e) => {
    e.preventDefault(); cancelAnimationFrame(raf); framed = false;
    const nk = clampK(V.k * Math.exp(-e.deltaY * 0.0016));
    const point = pointerOnPlane(e.clientX, e.clientY);
    V.cx += point.x * (1 / V.k - 1 / nk);
    V.cy += point.y * (1 / V.k - 1 / nk);
    V.k = nk;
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

  /** Обновить вид кортов: видимость по фильтру, выбранный, свободен/занят в выбранный час. */
  function paint({ visible, selected, freeAt }) {
    svg.classList.toggle('timed', !!freeAt);
    for (const c of courts) {
      const g = els[c.id], v = visible(c);
      g.classList.toggle('off', !v);
      g.classList.toggle('is-sel', selected === c.id);
      g.setAttribute('tabindex', v ? '0' : '-1');
      if (freeAt) { const f = freeAt(c); g.classList.toggle('free', f); g.classList.toggle('busy', !f); }
      else g.classList.remove('free', 'busy');
    }
  }

  function reframe() {
    if (framed) fitZone(zone, false);
    else {
      cancelAnimationFrame(raf);
      limits = viewLimits();
      render();
    }
  }

  new ResizeObserver(reframe).observe(stage);

  return {
    paint,
    fitZone,
    focusCourt,
    zoomBy: (f) => { framed = false; animateTo(V.cx, V.cy, clampK(V.k * f)); },
    toggleTilt: () => { setTilt(!d3); return d3; },
    get zone() { return zone; },
    hideTip: () => { tip.hidden = true; },
  };
}
