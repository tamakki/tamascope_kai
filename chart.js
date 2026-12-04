import symbols from './data/symbols.json';
import sabians from './data/sabians.json';
import signSymbols from './data/zodiac.json';
import { axes, bodiesById, isOpposite, majorIds, planetNames } from './catalog.js';
export { planetNames } from './catalog.js';
export const houseNames = {
  P: 'プラシーダス', C: 'キャンパナス', R: 'レジオモンタナス', K: 'コッホ',
  solar: 'ソーラー', solarSign: 'ソーラーサイン',
};
export const normalize = angle => (angle % 360 + 360) % 360;

function cuspDirection(cusps) {
  const forwardArc = cusps.reduce((total, cusp, index) =>
    total + normalize(cusps[(index + 1) % cusps.length] - cusp), 0);
  return forwardArc > 180 * cusps.length ? -1 : 1;
}
const signs = ['牡羊座', '牡牛座', '双子座', '蟹座', '獅子座', '乙女座', '天秤座', '蠍座', '射手座', '山羊座', '水瓶座', '魚座'];
const zodiac = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
const rulers = ['Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury', 'Venus', 'Pluto', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const traditionalRulers = ['Mars', 'Venus', 'Mercury', 'Moon', 'Sun', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Saturn', 'Jupiter'];
const kinds = [
  [0, 'hard', true], [30, 'soft'], [36, 'soft'], [40, 'soft'], [45, 'hard', true],
  [360 / 7, 'hard'], [60, 'soft', true], [72, 'soft', true], [90, 'hard', true],
  [120, 'soft', true], [135, 'hard'], [144, 'soft'], [150, 'hard'], [180, 'hard', true],
];
const aspectNames = ['コンジャンクション', 'セミセクスタイル', 'デシル', 'ノヴァイル', 'セミスクエア',
  'セプタイル', 'セクスタイル', 'クインタイル', 'スクエア', 'トライン', 'セスキスクエア',
  'バイクインタイル', 'クインカンクス', 'オポジション'];
export const aspectDefinitions = kinds.map(([angle, kind, broad], index) => ({
  id: String(index), angle, kind, name: aspectNames[index],
  defaults: broad ? [3, 5, 1, 3] : [2, 4, 1, 2],
}));
const center = 280;
const chartEdge = 255;
const zodiacInner = 211;
const axisIds = new Set(axes.map(({ id }) => id));
const ns = 'http://www.w3.org/2000/svg';
const chartColors = {
  light: { background: '#ffffff', ring: '#9aabc2', cusp: '#627792', note: '#536782', zodiac: '#172840',
    body: '#213858', badge: '#ffffff', border: '#8195b1', selected: '#8b5510', hard: '#be3652', soft: '#315fa4' },
  dark: { background: '#1a2638', ring: '#667b98', cusp: '#8195b1', note: '#b6c6df', zodiac: '#edf2ff',
    body: '#e2eaff', badge: '#25354c', border: '#8499b7', selected: '#ffd18a', hard: '#ff8fa2', soft: '#91bbff' },
};

function svg(tag, attributes, content) {
  const element = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (content !== undefined) element.textContent = content;
  return element;
}

export function symbol(name, x, y, size, color) {
  const entry = bodiesById.get(name);
  const graphic = symbols[entry?.symbol ?? name] ?? signSymbols[name];
  const node = svg('svg', { x, y, width: size, height: size, viewBox: graphic?.viewBox ?? '0 0 26 26', 'aria-hidden': 'true' });
  if (color) node.setAttribute('color', color);
  if (!graphic) {
    node.append(svg('circle', { cx: 13, cy: 13, r: 12, fill: 'none', stroke: 'currentColor' }));
    const number = String(entry?.number ?? name.slice(0, 2));
    node.append(svg('text', { x: 13, y: 16, 'text-anchor': 'middle', fill: 'currentColor',
      'font-size': number.length > 4 ? 6 : 9 }, number));
    return node;
  }
  node.innerHTML = graphic.body;
  if (entry?.rotate || entry?.marker) {
    const [left, top, width, height] = graphic.viewBox.split(/\s+/).map(Number);
    if (entry.rotate) {
      const group = svg('g', { transform: `rotate(180 ${left + width / 2} ${top + height / 2})` });
      group.append(...node.childNodes);
      node.append(group);
    }
    if (entry.marker) node.append(svg('text', { x: left + width - 1, y: top + height - 1,
      'text-anchor': 'end', fill: 'currentColor', stroke: '#fff', 'stroke-width': 2,
      'paint-order': 'stroke', 'font-size': height * .35, 'font-weight': 700 }, entry.marker));
  }
  return node;
}

function point(angle, radius, origin) {
  const radian = (angle - origin) * Math.PI / 180;
  return [center - radius * Math.cos(radian), center + radius * Math.sin(radian)];
}

function line(from, to, attributes = {}) {
  return svg('line', { x1: from[0], y1: from[1], x2: to[0], y2: to[1], ...attributes });
}

function label(text, position, properties = {}) {
  return svg('text', {
    x: position[0], y: position[1], 'text-anchor': 'middle', 'dominant-baseline': 'central',
    'font-size': 14, fill: '#23324b', ...properties,
  }, text);
}

export const formatAngle = angle => Number(angle.toFixed(1));

export function getAspects(bodies, orbs = {}) {
  const results = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      if (isOpposite(a.name, b.name)) continue;
      const difference = normalize(a.longitude - b.longitude);
      const distance = Math.min(difference, 360 - difference);
      const bothMajor = majorIds.has(a.name) && majorIds.has(b.name);
      for (const { id, angle, kind, name, defaults } of aspectDefinitions) {
        const delta = Math.abs(distance - angle);
        const limits = orbs[id] ?? defaults;
        const offset = bothMajor ? 0 : 2;
        const [tight, loose] = [limits[offset], limits[offset + 1]];
        const strength = delta <= tight ? 'tight' : 'loose';
        if (delta <= loose) results.push({ a, b, angle, name, delta, distance, kind, strength });
      }
    }
  }
  return results;
}

export function axisLongitudes({ ascendant, midheaven }) {
  return { ASC: ascendant, MC: midheaven, DSC: normalize(ascendant + 180), IC: normalize(midheaven + 180) };
}

export function chartBodies(model) {
  const values = axisLongitudes(model.houses[model.system]);
  return Object.entries({ ...model.positions, ...Object.fromEntries(model.axisIds.map(id => [id, values[id]])) })
    .map(([name, longitude]) => ({ name, longitude }));
}

function bindBodySelection(node, name, onSelect) {
  node.addEventListener('click', event => { event.stopPropagation(); onSelect(name); });
  node.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(name); }
  });
}

function renderFrame(root, origin, houses, layout, options, system, selected, onSelect, colors) {
  const { aspectRadius, outerRadius, innerRadius } = layout;
  root.append(svg('circle', { cx: center, cy: center, r: outerRadius, fill: colors.background }));
  const bounds = svg('g', { fill: 'none', stroke: colors.ring, 'stroke-width': 1 });
  for (const r of [outerRadius, innerRadius, aspectRadius]) {
    bounds.append(svg('circle', { cx: center, cy: center, r, ...(r === aspectRadius ? { 'data-aspect-ring': '' } : {}) }));
  }
  for (let i = 0; i < 12; i++) {
    bounds.append(line(point(i * 30, innerRadius, origin), point(i * 30, outerRadius, origin)));
    for (let j = 5; j < 30; j += 5) {
      bounds.append(line(point(i * 30 + j, innerRadius, origin), point(i * 30 + j, innerRadius + 5, origin)));
    }
  }
  root.append(bounds);
  const zodiacRing = svg('g', { color: colors.zodiac });
  for (let i = 0; i < 12; i++) {
    const angle = i * 30 + 15;
    const [signX, signY] = point(angle, innerRadius + 19, origin);
    const sign = symbol(zodiac[i], signX - 13.5, signY - 13.5, 27);
    sign.setAttribute('data-sign', zodiac[i]);
    zodiacRing.append(sign);
    const rulerName = (options.ruler === 'traditional' ? traditionalRulers : rulers)[i];
    const [rulerX, rulerY] = point(angle - 7, innerRadius + 19, origin);
    const ruler = svg('svg', { x: rulerX - 13, y: rulerY - 13, width: 26, height: 26, 'aria-hidden': 'true' });
    ruler.append(svg('rect', { width: 26, height: 26, fill: 'transparent' }),
      symbol(rulerName, 4, 4, 18, options.appearance?.[rulerName]?.color ?? options.symbolColor));
    ruler.setAttribute('data-ruler-for', zodiac[i]);
    ruler.setAttribute('data-ruler', rulerName);
    if (layout.placed.some(body => body.name === rulerName)) {
      ruler.removeAttribute('aria-hidden');
      ruler.setAttribute('role', 'button');
      ruler.setAttribute('tabindex', '0');
      ruler.setAttribute('aria-label', `${signs[i]}の支配星 ${planetNames[rulerName]}`);
      ruler.setAttribute('aria-pressed', String(selected === rulerName));
      ruler.classList.add('chart-ruler');
      bindBodySelection(ruler, rulerName, name => onSelect(name, 'ruler'));
    }
    zodiacRing.append(ruler);
  }
  root.append(zodiacRing);
  if (!houses) return;
  if (system === 'C') {
    root.append(line(point(houses.ascendant, innerRadius, origin),
      point(houses.ascendant, (innerRadius + aspectRadius) / 2, origin), {
        'data-asc-guide': '', stroke: colors.cusp, 'stroke-width': 1.25, 'stroke-dasharray': '2 3',
      }));
  }
  const direction = cuspDirection(houses.cusps);
  for (const [index, longitude] of houses.cusps.entries()) {
    const next = houses.cusps[(index + 1) % 12];
    root.append(line(point(longitude, aspectRadius, origin), point(longitude, innerRadius, origin), {
      'data-house-cusp': index + 1, stroke: colors.cusp, 'stroke-width': 1.25,
    }));
    const midpoint = longitude + direction * normalize(direction * (next - longitude)) / 2;
    root.append(label(index + 1, point(midpoint, aspectRadius + 13, origin),
      { 'data-house-number': '', fill: colors.note, 'font-size': 13 }));
  }
}

function placeBodies(bodies, origin, firstRadius, lastRadius, sizeFor, axes) {
  const placed = [...axes];
  const omitted = [];
  for (const body of bodies) {
    const size = sizeFor(body);
    let radius = firstRadius + size / 2;
    const limit = lastRadius - size / 2;
    for (; radius <= limit; radius += size + 1) {
      const [x, y] = point(body.longitude, radius, origin);
      if (placed.some(item => Math.hypot(x - item.x, y - item.y) < (item.size + size) / 2 + 1 - .0001)) continue;
      placed.push({ ...body, x, y, radius, size });
      break;
    }
    if (radius > limit) omitted.push(body);
  }
  return { placed, omitted };
}

export function chartLayout(bodies, origin, options = {}) {
  const planets = bodies.filter(body => !axisIds.has(body.name));
  const points = bodies.filter(body => axisIds.has(body.name));
  const zoom = (options.zoom ?? 100) / 100;
  const scale = body => zoom * (options.appearance?.[body.name]?.size ?? 100) / 100;
  const placePlanets = (innerRadius, firstRadius, sizeFor) => {
    const axes = points.map(body => {
      const size = 22 * scale(body);
      const radius = innerRadius - 2 - size / 2;
      const [x, y] = point(body.longitude, radius, origin);
      return { ...body, x, y, radius, size };
    });
    return placeBodies(planets, origin, firstRadius, innerRadius - 2, sizeFor, axes);
  };
  let innerRadius = zodiacInner;
  let best;
  if (options.expanded) {
    innerRadius = zodiacInner + 90;
    do {
      best = { ...placePlanets(innerRadius, 124, body => 30 * scale(body)), aspectRadius: 97 };
      if (best.omitted.length) innerRadius += 100;
    } while (best.omitted.length && innerRadius < 8000);
  } else {
    for (const size of [30, 26, 22, 18]) {
      for (let aspectRadius = size === 30 ? 97 : 30; aspectRadius >= 30; aspectRadius--) {
        const layout = placePlanets(innerRadius, aspectRadius + 27,
          body => Math.max(12, size * scale(body)));
        if (!best || layout.omitted.length < best.omitted.length) best = { ...layout, aspectRadius };
        if (!layout.omitted.length) break;
      }
      if (!best.omitted.length) break;
    }
  }
  const outerRadius = innerRadius + (chartEdge - zodiacInner);
  return { ...best, viewRadius: outerRadius + 47, innerRadius, outerRadius };
}

function drawSeparationLabels(root, bodies, separations, colors) {
  for (const { name, x, y } of bodies) {
    const separation = separations.get(name);
    if (separation === undefined) continue;
    root.append(label(`${Number(separation.toFixed(1))}°`, [x, y + 23], {
      'data-separation': '', 'data-for': name, 'pointer-events': 'none',
      'font-size': 12, fill: colors.selected, stroke: colors.background, 'stroke-width': 3, 'paint-order': 'stroke',
    }));
  }
}

export function renderChart(root, model, options, selected, onSelect) {
  const activeElement = root.contains(document.activeElement) ? document.activeElement : null;
  const focused = activeElement?.getAttribute('data-body');
  const focusedRuler = activeElement?.getAttribute('data-ruler-for');
  root.replaceChildren();
  const houses = model?.houses[model.system];
  const solar = model?.system === 'solar' || model?.system === 'solarSign';
  const origin = houses ? (solar ? houses.cusps[0] : houses.ascendant) : 0;
  const bodies = model ? chartBodies(model) : [];
  const layout = chartLayout(bodies, origin, options);
  const { placed, omitted, aspectRadius, viewRadius } = layout;
  const colors = chartColors[options.theme === 'dark' ? 'dark' : 'light'];
  root.setAttribute('viewBox', `${center - viewRadius} ${center - viewRadius} ${viewRadius * 2} ${viewRadius * 2}`);
  renderFrame(root, origin, houses, layout, options, model?.system, selected, onSelect, colors);
  if (!model) {
    root.append(label('日時と地点を入力してください', [center, center], { 'font-size': 15, fill: colors.note }));
    return [];
  }

  const aspects = getAspects(bodies, options.orbs).filter(aspect => options[aspect.kind] && options[aspect.strength]);
  const pattern = options.pattern;
  const patternEdges = new Set(pattern?.edges.map(edge => `${edge.a.name}/${edge.b.name}/${edge.angle}`));
  const edgeKey = edge => `${edge.a.name}/${edge.b.name}/${edge.angle}`;
  if (pattern) {
    const shown = new Set(aspects.map(edgeKey));
    aspects.push(...pattern.edges.filter(edge => !shown.has(edgeKey(edge))));
  }
  const rulerSelection = options.rulerSelection && selected;
  const active = options.highlight && selected && !rulerSelection;
  const separations = new Map();
  for (const aspect of aspects) {
    if (!active) break;
    const other = aspect.a.name === selected ? aspect.b.name : aspect.b.name === selected ? aspect.a.name : null;
    if (other) separations.set(other, aspect.distance);
  }
  for (const edge of aspects) {
    const { a, b, kind, strength } = edge;
    const focusedLine = pattern ? patternEdges.has(edgeKey(edge)) : !active || a.name === selected || b.name === selected;
    root.append(line(point(a.longitude, aspectRadius - 1, origin), point(b.longitude, aspectRadius - 1, origin), {
      'data-aspect-line': '',
      stroke: colors[kind],
      'stroke-width': focusedLine ? 1.4 : 1,
      'stroke-opacity': focusedLine ? .82 : .14,
      'stroke-dasharray': strength === 'loose' ? '4 3' : 'none',
    }));
  }

  for (const { name, x, y, size } of placed) {
    const isSelected = name === selected;
    const visible = pattern ? pattern.bodies.includes(name) :
      isSelected || (!rulerSelection && (!active || separations.has(name)));
    const node = svg('g', {
      role: 'button', tabindex: 0, 'aria-label': planetNames[name], 'aria-pressed': isSelected,
      'data-body': name, 'class': 'chart-body', color: isSelected ? colors.selected : colors.body, opacity: visible ? 1 : .28,
      'data-x': x, 'data-y': y,
    });
    const isAxis = axisIds.has(name);
    const iconSize = isAxis ? size : size * .6;
    if (isAxis) {
      node.append(svg('rect', { x: x - size / 2, y: y - size / 2, width: size, height: size, fill: 'transparent', 'data-axis-hit': '' }));
    } else {
      node.append(svg('circle', { cx: x, cy: y, r: size / 2, fill: colors.badge, stroke: isSelected ? colors.selected : colors.border }));
    }
    node.append(symbol(name, x - iconSize / 2, y - iconSize / 2, iconSize, options.appearance?.[name]?.color ?? options.symbolColor));
    bindBodySelection(node, name, onSelect);
    root.append(node);
    if (focused === name) node.focus({ preventScroll: true });
  }
  drawSeparationLabels(root, placed, separations, colors);
  if (focusedRuler) root.querySelector(`[data-ruler-for="${focusedRuler}"]`)?.focus({ preventScroll: true });
  return omitted.map(body => body.name);
}

export function zodiacPosition(longitude) {
  const index = Math.floor(longitude / 30);
  const within = longitude % 30;
  const deg = Math.floor(within);
  const min = Math.floor((within - deg) * 60);
  return { index, sign: signs[index], position: `${deg}°${min}′`, degree: deg };
}

export function bodyDetails(model, name) {
  const houses = model.houses[model.system];
  const longitude = chartBodies(model).find(body => body.name === name)?.longitude;
  const { index, sign, position, degree } = zodiacPosition(longitude);
  const direction = cuspDirection(houses.cusps);
  const house = houses.cusps.findIndex((cusp, i) =>
    normalize(direction * (longitude - cusp)) < normalize(direction * (houses.cusps[(i + 1) % 12] - cusp))) + 1;
  const sabianDegree = `${sign}${degree + 1}度`;
  const sabianText = sabians[Math.floor(longitude)];
  return { index, sign, position, house, sabianDegree, sabianText,
    location: `${sign} ${position} · 第${house}ハウス`, sabian: `${sabianDegree}　${sabianText}` };
}
