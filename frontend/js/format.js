// Форматирование дат, времени и цен. Даты приходят с сервера строками YYYY-MM-DD (время клуба).

const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const WDL = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export const parseIso = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const hh = (h) => String(h).padStart(2, '0') + ':00';
export const rub = (n) => n.toLocaleString('ru-RU') + ' ₽';
export const isWeekend = (iso) => { const g = parseIso(iso).getDay(); return g === 0 || g === 6; };

/** Часы начала слотов [17, 18, 19, 21] → «17:00–20:00, 21:00–22:00». */
export function hourRanges(hours) {
  const s = [...hours].sort((a, b) => a - b), out = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(`${hh(s[i])}–${hh(s[j] + 1)}`);
    i = j;
  }
  return out.join(', ');
}

export function dayShort(iso, index) {
  if (index === 0) return 'Сегодня';
  if (index === 1) return 'Завтра';
  const t = parseIso(iso);
  return `${WD[t.getDay()]}, ${t.getDate()}`;
}

export function dayLong(iso, index) {
  const t = parseIso(iso);
  const prefix = index === 0 ? 'сегодня, ' : index === 1 ? 'завтра, ' : WDL[t.getDay()] + ', ';
  return `${prefix}${t.getDate()} ${MON[t.getMonth()]}`;
}

/** Для ленты дат: «сб» и «19». */
export function dayParts(iso) {
  const t = parseIso(iso);
  return { wd: WD[t.getDay()], d: t.getDate() };
}

/** 1 корт, 2 корта, 5 кортов. */
export function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
}
