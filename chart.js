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

function longitudeLabel(longitude, fill, attributes, direction = 1) {
  const { index, position, sign } = zodiacPosition(longitude);
  const [degree, minute] = position.split('°');
  const group = svg('g', { color: fill, 'font-family': 'Arial, sans-serif', 'aria-label': `${sign} ${position}`, ...attributes });
  group.append(label(`${degree}°`, [-19 * direction, 0], { fill, 'font-size': 12 }),
    symbol(zodiac[index], -7, -7, 14),
    label(minute.padStart(3, '0'), [19 * direction, 0], { fill, 'font-size': 12 }));
  return group;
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
  const cuspLabels = [];
  for (const [index, longitude] of houses.cusps.entries()) {
    const next = houses.cusps[(index + 1) % 12];
    root.append(line(point(longitude, aspectRadius, origin), point(longitude, innerRadius, origin), {
      'data-house-cusp': index + 1, stroke: colors.cusp, 'stroke-width': 1.25,
    }));
    const midpoint = longitude + direction * normalize(direction * (next - longitude)) / 2;
    root.append(label(index + 1, point(midpoint, aspectRadius + 13, origin),
      { 'data-house-number': '', fill: colors.note, 'font-size': 13 }));
    if (options.mode === 'degrees') {
      let radius = outerRadius + 34;
      let position = point(longitude, radius, origin);
      while (cuspLabels.some(([x, y]) => Math.abs(x - position[0]) < 54 && Math.abs(y - position[1]) < 15)) {
        radius += 16;
        position = point(longitude, radius, origin);
      }
      cuspLabels.push(position);
      root.append(line(point(longitude, outerRadius, origin), point(longitude, outerRadius + 5, origin),
        { stroke: colors.cusp, 'stroke-width': 1.25 }));
      root.append(longitudeLabel(longitude, colors.note, {
        transform: `translate(${position.join(' ')})`, 'data-cusp-longitude': index + 1,
      }));
    }
  }
  return cuspLabels;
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

function placeOnCircle(bodies, origin, radius, spacing) {
  if (!bodies.length) return [];
  const ordered = bodies.map(body => ({ ...body, angle: normalize(body.longitude) }))
    .sort((a, b) => a.angle - b.angle);
  let cut = 0;
  let largestGap = 0;
  for (const [index, body] of ordered.entries()) {
    const next = ordered[(index + 1) % ordered.length].angle + (index === ordered.length - 1 ? 360 : 0);
    if (next - body.angle <= largestGap) continue;
    largestGap = next - body.angle;
    cut = (index + 1) % ordered.length;
  }
  const start = ordered[cut].angle - largestGap / 2;
  const rotated = [...ordered.slice(cut), ...ordered.slice(0, cut)];
  // Fit the angular offsets of neighboring bodies together when their minimum gaps conflict.
  const groups = [];
  for (const [index, body] of rotated.entries()) {
    groups.push({ count: 1, total: start + normalize(body.angle - start) - index * spacing });
    while (groups.length > 1) {
      const last = groups.at(-1);
      const previous = groups.at(-2);
      if (previous.total / previous.count <= last.total / last.count) break;
      previous.count += last.count;
      previous.total += last.total;
      groups.pop();
    }
  }
  const minimum = start + spacing / 2;
  const maximum = minimum + 360 - rotated.length * spacing;
  let index = 0;
  return groups.flatMap(({ total, count }) => {
    const offset = Math.min(maximum, Math.max(minimum, total / count));
    return Array.from({ length: count }, () => {
      const displayLongitude = offset + index * spacing;
      const [x, y] = point(displayLongitude, radius, origin);
      return { ...rotated[index++], displayLongitude, x, y, radius };
    });
  });
}

function degreeLayout(bodies, origin, options, scale) {
  const sized = bodies.map(body => ({ ...body, size: Math.max(12, (axisIds.has(body.name) ? 22 : 30) * scale(body)) }));
  const largest = Math.max(30, ...sized.map(body => body.size));
  let innerRadius = options.expanded ? zodiacInner + 90 : zodiacInner;
  let radius, spacing, capacity;
  do {
    radius = innerRadius - largest / 2 - 14;
    spacing = Math.max(2 * Math.asin((largest + 2) / (2 * radius)),
      2 * Math.asin(12 / (radius - largest / 2 - 52))) * 180 / Math.PI;
    capacity = Math.floor(360 / spacing);
    if (!options.expanded || capacity >= sized.length || innerRadius >= 8000) break;
    innerRadius += 100;
  } while (true);
  const outerRadius = innerRadius + chartEdge - zodiacInner;
  return {
    placed: placeOnCircle(sized.slice(0, capacity), origin, radius, spacing),
    omitted: sized.slice(capacity),
    aspectRadius: Math.min(97, radius - largest / 2 - 92),
    innerRadius, outerRadius, viewRadius: outerRadius + 62,
  };
}

export function chartLayout(bodies, origin, options = {}) {
  const planets = bodies.filter(body => !axisIds.has(body.name));
  const points = bodies.filter(body => axisIds.has(body.name));
  const zoom = (options.zoom ?? 100) / 100;
  const scale = body => zoom * (options.appearance?.[body.name]?.size ?? 100) / 100;
  if (options.mode === 'degrees') return degreeLayout([...points, ...planets], origin, options, scale);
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

function drawSeparationLabels(root, bodies, separations, colors, origin) {
  for (const { name, x, y, size, radius, displayLongitude } of bodies) {
    const separation = separations.get(name);
    if (separation === undefined) continue;
    const position = displayLongitude === undefined ? [x, y + 23] :
      point(displayLongitude, radius - size / 2 - 80, origin);
    root.append(label(`${Number(separation.toFixed(1))}°`, position, {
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
  const cuspLabels = renderFrame(root, origin, houses, layout, options, model?.system, selected, onSelect, colors) ?? [];
  const extent = Math.max(viewRadius, ...cuspLabels.map(([x, y]) =>
    Math.max(Math.abs(x - center) + 32, Math.abs(y - center) + 10)));
  root.setAttribute('viewBox', `${center - extent} ${center - extent} ${extent * 2} ${extent * 2}`);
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

  const leaders = svg('g', { 'pointer-events': 'none' });
  if (options.mode === 'degrees') root.append(leaders);
  for (const { name, x, y, size, longitude, displayLongitude, radius } of placed) {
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
    if (displayLongitude !== undefined) {
      const stroke = isSelected ? colors.selected : colors.cusp;
      const anchor = point(longitude, layout.innerRadius, origin);
      if (Math.min(normalize(displayLongitude - longitude), normalize(longitude - displayLongitude)) > .001) {
        const fraction = size / 2 / Math.hypot(anchor[0] - x, anchor[1] - y);
        const edge = [x + (anchor[0] - x) * fraction, y + (anchor[1] - y) * fraction];
        leaders.append(line(anchor, edge, {
          'data-body-leader': name, stroke, 'stroke-width': 1, opacity: visible ? .8 : .25,
        }));
      }
      const position = point(displayLongitude, radius - size / 2 - 33, origin);
      const inward = normalize(origin - displayLongitude + 180) - 180;
      const direction = Math.abs(inward) > 90 ? -1 : 1;
      const rotation = direction === 1 ? inward : inward + 180;
      node.append(longitudeLabel(longitude, isSelected ? colors.selected : colors.body, {
        transform: `translate(${position.join(' ')}) rotate(${rotation})`, 'data-body-longitude': name,
      }, direction));
    }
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
  drawSeparationLabels(root, placed, separations, colors, origin);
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
