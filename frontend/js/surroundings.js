// Координаты плана кортов. На прямом участке шоссе обе остановки,
// разметка и переходы привязаны к кромкам проезжих частей.
const near = { y: 3210, width: 120, stop: 1524, side: -1 };
const far = { y: 3380, width: 150, stop: 2410, side: 1 };
const bayDepth = 35;
const zebraX = 1960;
const edge = (road) => road.y + road.side * road.width / 2;

function crossing(x, y, angle, width, size = 13) {
  return `<path transform="translate(${x} ${y}) rotate(${angle})" d="M0 0h${width}"
    stroke="var(--court-net)" stroke-dasharray="${size / 4} ${size / 4}" stroke-width="${size}"/>`;
}

function carriageway(road, d) {
  const { y, width, stop, side } = road;
  // Один и тот же изгиб для оси и пунктирных линий. Под зеброй разрыв.
  const bay = `M-190 0C-145 0 -130 ${bayDepth} -77 ${bayDepth}H77C130 ${bayDepth} 145 0 190 0`;
  return `<g transform="translate(0 ${y})">
    <path d="${d}" stroke="var(--surface)" stroke-width="${width + 10}"/>
    <path d="${d}" stroke-width="${width}"/>
    <g transform="translate(${stop} ${side * width / 2}) scale(1 ${side})">
      <path d="${bay}V-6H-190Z" fill="var(--map-asphalt)" stroke="none"/>
      <path d="${bay}" stroke="var(--surface)" stroke-width="5"/>
      <path d="M-104 0H104" stroke="var(--court-line)" stroke-width="3" stroke-dasharray="14 12"/>
    </g>
    <g stroke="var(--court-line)" stroke-width="4" stroke-dasharray="27 28">
      <path d="${d}" transform="translate(0 ${width / 6})"/>
      <path d="${d}" transform="translate(0 ${-width / 6})"/>
    </g>
    <path d="M${zebraX} ${-width / 2}v${width}" stroke-width="68"/>
    ${crossing(zebraX, -width / 2 + 5, 90, width - 10, 40)}
  </g>`;
}

// Дороги соединяются без обводки поперёк проезда.
const street = 'M1440 -6000V950C1440 1180 1370 1530 1370 1690V2100C1370 2360 1260 2670 1260 2860Q1260 2990 1390 2990H2003';
// Тупик над первым корпусом. Конец у служебных построек — точка
// (161, 273) на схеме улиц, начало — у Малой Летовской (355, 16).
const northRoad = 'M537 -224L755 -238Q811 -242 872 -230L1127 -173Q1280 -142 1340 -150Q1370 -156 1395 -165H1398';
const eastRoad = 'M4850 -4100Q2630 875 1620 2810Q1555 2910 1555 2940V2943';

// Горловина выезда: обе стороны касаются кромки шоссе по горизонтали.
const exitOuter = 'M2000 2966.5Q2120 2966.5 2120 3045V3090Q2120 3147.5 2260 3147.5';
const exitInner = 'Q2073 3147.5 2073 3090V3045Q2073 3013.5 2000 3013.5';

// Закругления с двух сторон Т-образного перекрёстка. Локальная ось X
// направлена вдоль примыкающей дороги, начало — на ближней кромке улицы.
function junction(x, y, angle, width, radius) {
  const r = radius, h = width / 2;
  const upper = `M${-r} ${-h}Q0 ${-h} 0 ${-h - r}`;
  const lower = `M0 ${h + r}Q0 ${h} ${-r} ${h}`;
  return `<g transform="translate(${x} ${y}) rotate(${angle})">
    <path d="${upper}h7v${width + 2 * r}h-7Q0 ${h} ${-r} ${h}Z" fill="var(--map-asphalt)" stroke="none"/>
    <path d="${upper}${lower}" stroke="var(--surface)" stroke-width="4" fill="none"/>
  </g>`;
}

// Пешеходные площадки рисуем под асфальтом. Зебра на съезде
// проходит поперёк прямого отрезка, а на шоссе — через островок.
const sidewalks = `
<g fill="none" stroke="var(--map-paving)" stroke-linejoin="round">
  <path stroke-width="23" d="M1080 1956H1283Q1324 1956 1324 1997V2100
    C1324 2360 1214 2670 1214 2860Q1214 3036 1390 3036H1840
    Q1890 3036 1920 3056L1960 3068H2160
    Q2170 3068 2170 3046C2170 2940 2100 2922 1990 2922H1559"/>
  <path stroke-width="36" d="M${zebraX} 3068V3465"/>
  <path stroke-width="23" d="M${zebraX} 3460q0 18 18 18H2170Q2198 3478 2225 3498T2280 3514H2474"/>
  <path stroke-width="24" d="M${near.stop} 3035V3100"/>
</g>
<g fill="var(--map-paving)">
  <rect x="${near.stop - 76}" y="${edge(near) - bayDepth - 35}" width="152" height="35" rx="4"/>
  <rect x="${far.stop - 76}" y="${edge(far) + bayDepth}" width="152" height="35" rx="4"/>
</g>`;

const roads = `
<g fill="none" stroke="var(--map-asphalt)" stroke-linejoin="round">
  ${carriageway(near, 'M-6500 -710L-1950 -270C-740 -155 60 0 950 0H2680C3400 0 3700 -45 4260 -45H6400')}
  ${carriageway(far, 'M-6500 -710L-1950 -250C-740 -130 60 0 950 0H2680C3400 0 3700 140 4260 140H6400')}
  <path d="${street}" stroke-width="52" stroke="var(--surface)"/>
  <path d="${street}" stroke-width="42"/>
  <path d="${northRoad}" stroke-width="20" stroke-linecap="round"/>
  <path d="${eastRoad}" stroke-width="20"/>
  ${junction(1417, -165, 0, 20, 22)}
  ${junction(1555, 2967, 90, 20, 27)}
  <path d="${exitOuter}V3158H2040V3147.5${exitInner}Z"
    fill="var(--map-asphalt)" stroke="none"/>
  <path d="${exitOuter}M2040 3147.5${exitInner}" stroke="var(--surface)" stroke-width="5"/>
  ${crossing(2078, 3068, 0, 38, 32)}
</g>`;

// Разметка парковок в системе координат аэрофото (1920 × 1280).
// Каждый ряд задан точкой начала, числом секций и направлением.
function bays(x, y, count, angle, depth = 31) {
  const ticks = Array.from({ length: count + 1 }, (_, i) => `M${i * 16} 0v${depth}`).join('');
  return `<path transform="translate(${x} ${y}) rotate(${angle})" d="M0 0h${count * 16}${ticks}"/>`;
}

// Посадки вдоль внешней стороны ограды и между двумя въездами.
function trees(x, y, count, angle = 0) {
  const crowns = Array.from({ length: count }, (_, i) =>
    `<use href="#tree" transform="translate(${i * 25} ${Math.sin(i * 5) * 7}) scale(${0.75 + (i % 4) / 8})"/>`);
  return `<g transform="translate(${x} ${y}) rotate(${angle})">${crowns.join('')}</g>`;
}

const parkingLot = `
<g transform="translate(-476 2733.5) rotate(-90) scale(1.63)">
  <defs>
    <g id="tree">
      <circle cx="4" cy="5" r="15" fill="var(--map-shade)"/>
      <circle r="15" fill="var(--map-leaf)"/>
      <circle cx="-3" cy="-3" r="11" fill="var(--map-crown)"/>
    </g>
    <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <rect width="6" height="6" fill="var(--map-hatch)"/>
      <rect width="3" height="6" fill="var(--court-net)"/>
    </pattern>
    <path id="arrow" d="M0 -12L5 -2H1V11H-1V-2H-5Z"/>
  </defs>
  ${trees(170, 272, 32)}${trees(640, 248, 13)}${trees(1020, 266, 24)}
  ${trees(79, 358, 17, 90)}${trees(580, 1030, 26, 2)}
  ${trees(791, 1063, 10, 4)}${trees(1350, 1074, 12, 2)}
  ${trees(240, 1010, 9, 2)}
  <path fill="var(--map-grass)" stroke="var(--wall)" stroke-width="2" d="M105 303L1680 301L1672 1042L105 981Z"/>
  <path fill="var(--map-lot)" stroke="var(--surface)" stroke-width="3" d="
    M330 331Q330 310 351 310H900C947 310 950 307 990 307H1632Q1659 307 1659 334V978Q1659 1005 1632 1004L1326 994
    Q1290 993 1290 1030V1120H1244V1030Q1244 990 1204 989
    L1058 983C1008 981 985 939 936 939H580Q536 939 536 987V1072H489
    V955Q489 909 443 909H350Q330 909 330 889Z"/>
  <path fill="var(--map-grass)" stroke="var(--surface)" stroke-width="3" d="
    M891 387Q891 365 906 365Q917 365 917 376V875Q917 886 906 886Q891 886 891 864Z
    M1007 385Q1007 352 1030 352V906Q1007 906 1007 873Z"/>
  <g fill="none" stroke="var(--court-net)" stroke-width="2.1">
    ${bays(1654, 341, 25, 90)}${bays(1654, 915, 4, 90)}
    ${bays(1200, 980, 10, 182)}${bays(1587, 994, 16, 182)}
    ${bays(1006, 362, 4, 90, 28)}${bays(1006, 483, 3, 90, 28)}${bays(1006, 574, 19, 90, 28)}
    ${bays(920, 871, 25, -90, 26)}${bays(920, 431, 3, -90, 26)}
    ${bays(464, 407, 4, -90)}${bays(558, 351, 3, 90)}
    ${bays(348, 540, 5, -90)}${bays(348, 897, 12, -90)}
    ${bays(444, 495, 7, 90)}${bays(448, 607, 7, -90)}
    ${bays(444, 637, 14, 90)}${bays(448, 861, 14, -90)}
    <path d="M413 495Q413 482 426 482H466Q479 482 479 495M413 861Q413 874 426 874H466Q479 874 479 861"/>
  </g>
  <!-- Площадка у входа в корпус 1 и примыкающая к ней штриховка. -->
  <g fill="var(--map-paving)">
    <path d="M1006 484H1034V581H1006Z M1006 681H1034V697H1006Z M1006 791H1034V807H1006Z"/>
    <path d="M329 610H334V632H329Z M499 610H514V632H499Z"/>
  </g>
  <path d="M1015 528V565M1020 528V565M1025 528V565" stroke="var(--wall)" stroke-width="2"/>
  <g stroke="var(--court-net)" stroke-width="2" fill="none">
    <rect x="978" y="531" width="28" height="23" fill="url(#hatch)"/>
    <path d="M1006 554V574"/>
  </g>
  ${crossing(333, 621, 0, 166, 16)}
  <g fill="var(--court-net)">
    <use href="#arrow" transform="translate(498 720)"/>
    <use href="#arrow" transform="translate(498 539)"/>
    <use href="#arrow" transform="translate(395 535) rotate(180)"/>
    <use href="#arrow" transform="translate(395 682) rotate(180)"/>
  </g>
  <g fill="var(--map-leaf)">
    <rect x="1010" y="376" width="17" height="52" rx="8"/>
    <rect x="1010" y="466" width="17" height="14" rx="5"/>
    <rect x="1010" y="585" width="17" height="92" rx="8"/>
    <rect x="1010" y="701" width="17" height="86" rx="8"/>
    <rect x="1010" y="811" width="17" height="65" rx="8"/>
    <rect x="897" y="480" width="14" height="378" rx="7"/>
  </g>
  <g fill="var(--hall)" stroke="var(--wall)" stroke-width="2">
    <path d="M835 438H1038V462H835Z"/>
    <path d="M1615 757h40v145h-40Z M420 921h48v36h-48Z"/>
    <path d="M638 947H770V985H638ZM786 947H855V979H786ZM865 947H940V976H865Z"/>
    <path d="M1730 462H1828V506H1730ZM1730 518H1796V603H1730Z"/>
  </g>
</g>`;

// Два въезда: подложка заходит на асфальт, закругления сходятся
// с левым краем Малой Летовской без шва на стыке.
function driveway(x, y) {
  return `<g transform="translate(${x} ${y})">
    <path fill="var(--map-lot)" d="M-120 -38H-34V38H-120Z"/>
    <path fill="none" stroke="var(--surface)" stroke-width="4" d="M-120 -38H-34M-120 38H-34"/>
    ${junction(0, 0, 0, 76, 35)}
  </g>`;
}

// Тротуар у второго въезда проходит через ограду.
const entrances = `
<g fill="var(--map-paving)">
  <path d="M956 1811H979V1922Q979 1944.5 1001 1944.5H1150V1967.5H996Q956 1967.5 956 1927Z"/>
</g>`;

export const surroundings = sidewalks + roads + parkingLot + driveway(1417, 668) + driveway(1347, 1898) + entrances;

// Для двух направлений используем название с карты клуба.
function busStop(road, overview) {
  const name = 'Малая Летовская улица';
  const scale = overview ? 1 : 0.55;
  const y = edge(road) + road.side * (bayDepth + 62 * scale);
  return `<g class="bus-stop" role="img" aria-label="Остановка «${name}»"
    transform="translate(${road.stop} ${y}) scale(${scale})">
    <rect x="-58" y="-58" width="116" height="116" rx="24"/>
    <path fill="var(--court-net)" fill-rule="evenodd" transform="translate(0 76) scale(.8)"
      d="M-42 -125Q-42 -144 0 -144T42 -125V-68Q42 -60 34 -60V-49H19V-60H-19V-49H-34V-60Q-42 -60 -42 -68Z M-32 -121V-91H32V-121Z M-31 -75a6 6 0 1 0 12 0a6 6 0 1 0 -12 0 M19 -75a6 6 0 1 0 12 0a6 6 0 1 0 -12 0"/>
    <text class="stop-name" x="-85" y="27">${name}</text>
  </g>`;
}

export function signs(overview) {
  function parking(x, y) {
    return `<g transform="translate(${x} ${y}) scale(${overview ? 0.45 : 0.33})">
      <title>Парковка</title>
      <rect x="-47" y="-47" width="94" height="94" rx="21"/>
      <text y="27" x="0" font-size="76">P</text></g>`;
  }
  return `
    ${overview ? `<g class="area-name">
      <text x="-198" y="610">Корпус 1</text>
      <text x="-198" y="1450">Корпус 2</text>
      <text x="-198" y="2300">Улица</text>
    </g>` : ''}
    <g class="map-sign">
      ${parking(580, 1165)}${parking(793, 1924)}${parking(1051, 420)}
      ${busStop(near, overview)}
      ${busStop(far, overview)}
    </g>
    <g class="road-name" style="font-size:${overview ? 93 : 34}px">
      <text transform="translate(1413 1250) rotate(-86)">Малая Летовская ул.</text>
      <text transform="translate(620 3290)">Новомихайловское шоссе</text>
    </g>`;
}
