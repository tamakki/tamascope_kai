import { axisLongitudes, bodyDetails, chartBodies, formatAngle, getAspects, planetNames, symbol, zodiacPosition } from './chart.js';
import { bodiesById, majorIds } from './catalog.js';

const shapes = [
  ['グランドトライン', [0, 120, 240]],
  ['Tスクエア', [0, 90, 180]],
  ['グランドクロス', [0, 90, 180, 270]],
  ['ヨッド', [0, 60, 210]],
  ['カイト', [0, 120, 180, 240]],
  ['ミスティックレクタングル', [0, 60, 180, 240]],
  ['グランドセクスタイル', [0, 60, 120, 180, 240, 300]],
];
export const patternNames = shapes.map(([name]) => name);
const key = (a, b, angle) => `${[a, b].sort().join('/')}/${angle}`;
const axes = ['ASC', 'MC', 'DSC', 'IC'];

// Astrodienst's stationary-phase limits in arcseconds per day.
const stationLimits = new Map([
  ['Mercury', 300], ['Venus', 180], ['Mars', 90], ['Jupiter', 60],
  ['Saturn', 60], ['Uranus', 20], ['Neptune', 10], ['Pluto', 10],
]);

function motionLabel(model, name) {
  const stationLimit = stationLimits.get(name);
  if (stationLimit !== undefined && Math.abs(model.longitudeSpeeds?.[name]) <= stationLimit / 3600) return '留';
  return model.retrogrades?.[name] ? '逆行' : '';
}

export function findPatterns(bodies, aspects) {
  const adjacent = new Map(bodies.map(({ name }) => [name, new Map()]));
  for (const edge of aspects) {
    for (const [from, to] of [[edge.a.name, edge.b.name], [edge.b.name, edge.a.name]]) {
      const byAngle = adjacent.get(from);
      if (!byAngle.has(edge.angle)) byAngle.set(edge.angle, new Map());
      byAngle.get(edge.angle).set(to, edge);
    }
  }
  return shapes.flatMap(([name, angles]) => {
    const patterns = new Map();
    function visit(members, edges) {
      if (members.length === angles.length) {
        const id = `${name}/${members.toSorted().join('/')}`;
        if (!patterns.has(id)) patterns.set(id, { id, name, bodies: members, edges });
        return;
      }
      const angle = angles[members.length];
      const links = members.map((member, index) => {
        const difference = angle - angles[index];
        return adjacent.get(member).get(Math.min(difference, 360 - difference));
      });
      if (links.some(link => !link)) return;
      const smallest = links.reduce((a, b) => a.size <= b.size ? a : b);
      for (const candidate of smallest.keys()) {
        const family = bodiesById.get(candidate)?.family;
        if (members.includes(candidate) || (family && members.some(member => bodiesById.get(member)?.family === family))) continue;
        if (links.every(link => link.has(candidate))) {
          visit([...members, candidate], [...edges, ...links.map(link => link.get(candidate))]);
        }
      }
    }
    for (const { name: first } of bodies) visit([first], []);
    return [...patterns.values()];
  });
}

export function resultData(model, options = {}) {
  const bodies = chartBodies(model);
  const rows = bodies.filter(body => !axes.includes(body.name)).map(({ name }) =>
    ({ name, motion: motionLabel(model, name), ...bodyDetails(model, name) }));
  const aspects = getAspects(bodies, options.orbs);
  const pairs = new Map();
  for (const edge of aspects) {
    const pair = key(edge.a.name, edge.b.name, '');
    if (!pairs.has(pair)) pairs.set(pair, []);
    pairs.get(pair).push(edge);
  }
  for (const edges of pairs.values()) edges.sort((a, b) => a.delta - b.delta || a.angle - b.angle);
  const definitions = [
    ['4区分', ['火', '地', '風', '水']], ['3区分', ['活動', '不動', '柔軟']], ['2区分', ['男性', '女性']],
  ];
  const counted = rows.filter(row => majorIds.has(row.name) || bodiesById.get(row.name)?.number);
  const groups = definitions.map(([heading, names]) => ({
    heading, groups: names.map((name, index) => ({ name, bodies: counted.filter(row => row.index % names.length === index).map(row => row.name) })),
  }));
  const houses = model.houses[model.system];
  const cusps = houses.cusps.map((longitude, index) => [`第${index + 1}ハウス`, longitude]);
  const housePositions = [...Object.entries(axisLongitudes(houses)), ...cusps].map(([name, longitude]) =>
    ({ name, ...zodiacPosition(longitude) }));
  return { rows, pairs, patterns: findPatterns(bodies, aspects), groups, housePositions,
    appearance: options.appearance ?? {}, symbolColor: options.symbolColor };
}

export function subsetResults(data, names) {
  return {
    appearance: data.appearance,
    symbolColor: data.symbolColor,
    housePositions: data.housePositions,
    rows: data.rows.filter(row => names.has(row.name)),
    pairs: data.pairs,
    patterns: data.patterns.filter(pattern => pattern.bodies.every(name => names.has(name) || axes.includes(name))),
    groups: data.groups.map(group => ({
      ...group,
      groups: group.groups.map(item => ({ ...item, bodies: item.bodies.filter(name => names.has(name)) })),
    })),
  };
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}
const tableHeading = text => element('th', text);
const namesOf = members => members.map(name => planetNames[name]).join('・');
export const aspectLabel = edge => `${formatAngle(edge.angle)} (${edge.delta.toFixed(1)})`;
export const pairFor = (data, a, b) => data.pairs.get(key(a, b, '')) ?? [];

function positionTable(data) {
  const table = element('table', undefined, 'positions');
  const headers = ['シンボル', '天体名', 'サイン名', '位置', 'ハウス', '逆行', 'サビアン度数', 'サビアンシンボル'];
  const header = element('tr');
  header.append(...headers.map(text => { const cell = tableHeading(text); cell.scope = 'col'; return cell; }));
  table.createTHead().append(header);
  const body = table.createTBody();
  for (const row of data.rows) {
    const tr = body.insertRow();
    tr.insertCell().append(symbol(row.name, 0, 0, 19, data.appearance?.[row.name]?.color ?? data.symbolColor));
    for (const value of [planetNames[row.name], row.sign, row.position, row.house, row.motion, row.sabianDegree, row.sabianText]) {
      tr.insertCell().textContent = value;
    }
  }
  return table;
}

function aspectTable(data, dialog) {
  const table = element('table', undefined, 'aspect-grid');
  const body = table.createTBody();
  for (const [index, row] of data.rows.entries()) {
    const tr = body.insertRow();
    for (const column of data.rows.slice(0, index)) {
      const td = tr.insertCell();
      const edges = pairFor(data, row.name, column.name);
      if (!edges.length) continue;
      const button = element('button', undefined, 'aspect-cell');
      button.type = 'button';
      button.setAttribute('aria-label', `${planetNames[row.name]}と${planetNames[column.name]}のアスペクト`);
      const closest = edges[0];
      const value = element('span', undefined, `${closest.kind} ${closest.strength}`);
      value.append(element('div', formatAngle(closest.angle)), element('div', `(${closest.delta.toFixed(1)})`));
      button.append(value);
      button.addEventListener('click', () => {
        const content = dialog.querySelector('.aspect-dialog-content');
        content.replaceChildren(...[row, column].map(item => element('p',
          `${planetNames[item.name]} · ${item.sign} · 第${item.house}ハウス`)));
        for (const edge of edges) content.append(element('p', `${edge.name} · ${formatAngle(edge.angle)}°`));
        dialog.showModal();
      });
      td.append(button);
    }
    const diagonal = tr.insertCell();
    diagonal.className = 'diagonal';
    diagonal.setAttribute('role', 'rowheader');
    diagonal.append(element('span', planetNames[row.name]));
    diagonal.colSpan = data.rows.length - index;
  }
  return table;
}

function housePositionTable(positions) {
  const table = element('table', undefined, 'house-positions');
  const header = table.createTHead().insertRow();
  for (const title of ['軸・カスプ', 'サイン名', 'サイン内の位置']) {
    const heading = tableHeading(title);
    heading.scope = 'col';
    header.append(heading);
  }
  const body = table.createTBody();
  for (const { name, sign, position } of positions) {
    const row = body.insertRow();
    const heading = tableHeading(name);
    heading.scope = 'row';
    row.append(heading);
    row.insertCell().textContent = sign;
    row.insertCell().textContent = position;
  }
  return table;
}

let matrixResizeObserver;

function renderAspectTable(data, dialog) {
  const scroller = document.querySelector('#aspect-table');
  const sideLayer = scroller.nextElementSibling;
  const table = aspectTable(data, dialog);
  const pinned = element('div', undefined, 'matrix-pinned');
  const labels = Array.from(table.querySelectorAll('.diagonal span'));
  const columns = Array.from(table.tBodies[0].rows[labels.length - 1]?.cells ?? []);
  const row = element('div', undefined, 'matrix-pinned-row');
  row.setAttribute('aria-hidden', 'true');
  const rightEdge = element('div', undefined, 'matrix-pinned-right');
  const fullName = element('div', undefined, 'matrix-full-name');
  fullName.hidden = true;
  let dismissTimer;
  const dismissName = () => {
    clearTimeout(dismissTimer);
    fullName.hidden = true;
  };
  const rightHeadings = labels.map(label => {
    const button = element('button', label.textContent);
    button.type = 'button';
    button.addEventListener('click', () => {
      dismissName();
      if (button.scrollWidth <= button.clientWidth) return;
      fullName.textContent = button.textContent;
      fullName.style.right = rightEdge.style.right;
      fullName.hidden = false;
      const y = button.getBoundingClientRect().top - sideLayer.getBoundingClientRect().top;
      fullName.style.top = `${Math.max(0, Math.min(y, scroller.clientHeight - fullName.offsetHeight))}px`;
      dismissTimer = setTimeout(dismissName, 3000);
    });
    return button;
  });
  rightEdge.append(...rightHeadings);
  const headings = labels.map((_, index) => {
    const heading = element('span');
    heading.style.gridColumn = index + 1;
    return heading;
  });
  row.append(...headings);
  pinned.append(row);
  sideLayer.replaceChildren(rightEdge, fullName);
  scroller.replaceChildren(pinned, table);
  const update = () => {
    const pinBounds = pinned.getBoundingClientRect();
    const left = pinBounds.left;
    const viewport = scroller.getBoundingClientRect();
    const top = viewport.top + scroller.clientTop;
    const right = viewport.left + scroller.clientLeft + scroller.clientWidth;
    const visible = pinned.getClientRects().length > 0;
    const labelBounds = visible ? labels.map(label => label.getBoundingClientRect()) : [];
    const hiddenAbove = labelBounds.map(bounds => scroller.scrollTop > 0 && bounds.top < top);
    if (visible) {
      rightEdge.style.right = `${viewport.right - right}px`;
      rightEdge.style.height = `${scroller.clientHeight}px`;
    }
    if (hiddenAbove.some(Boolean)) {
      const bounds = columns.map(column => column.getBoundingClientRect());
      row.style.left = `${bounds[0].left - left}px`;
      row.style.gridTemplateColumns = bounds.map(column => `${column.width}px`).join(' ');
    }
    for (const [index, heading] of headings.entries()) {
      heading.hidden = !hiddenAbove[index];
      if (!heading.hidden) heading.textContent = labels[index].textContent;
      const side = rightHeadings[index];
      const bounds = labelBounds[index];
      side.toggleAttribute('data-offscreen', !bounds || hiddenAbove[index] || bounds.right <= right ||
        bounds.bottom <= top || bounds.top >= top + scroller.clientHeight);
      side.textContent = labels[index].textContent;
      if (side.hasAttribute('data-offscreen')) continue;
      const rowBounds = labels[index].closest('tr').getBoundingClientRect();
      side.style.top = `${rowBounds.top - viewport.top}px`;
      side.style.height = `${rowBounds.height}px`;
    }
  };
  scroller.onscroll = () => {
    dismissName();
    update();
  };
  matrixResizeObserver?.disconnect();
  matrixResizeObserver = new ResizeObserver(update);
  matrixResizeObserver.observe(scroller);
  matrixResizeObserver.observe(table);
  update();
}

export function renderResults(data, patternOptions, pattern, onPattern) {
  document.querySelector('#positions').replaceChildren(positionTable(data));
  document.querySelector('#house-positions').replaceChildren(housePositionTable(data.housePositions));
  const dialog = document.querySelector('#aspect-dialog');
  renderAspectTable(data, dialog);
  const section = document.querySelector('#patterns-section');
  section.hidden = !patternOptions.show;
  const list = document.querySelector('#patterns');
  list.replaceChildren();
  if (patternOptions.show) {
    const patterns = data.patterns.filter(item => patternOptions.types.has(item.name));
    if (!patterns.length) list.append(element('p', '成立した複合アスペクトはありません。', 'hint'));
    for (const item of patterns) {
      const button = element('button', undefined, 'pattern-button');
      button.type = 'button';
      button.setAttribute('aria-pressed', item.id === pattern?.id);
      button.append(element('strong', item.name), element('span', namesOf(item.bodies)));
      button.append(element('small', item.edges.map(edge =>
        `${planetNames[edge.a.name]}–${planetNames[edge.b.name]} ${aspectLabel(edge)}`).join(' / ')));
      button.addEventListener('click', () => onPattern(item));
      list.append(button);
    }
  }
  const groups = document.querySelector('#groups');
  groups.replaceChildren();
  for (const group of data.groups) {
    const card = element('section', undefined, 'group-card');
    card.append(element('h3', group.heading));
    for (const item of group.groups) {
      const row = element('div', undefined, 'group-row');
      row.append(element('span', `${item.name} ${item.bodies.length}`));
      const members = element('div', undefined, 'group-names');
      for (const name of item.bodies) {
        const member = element('span', undefined, 'group-member');
        member.append(symbol(name, 0, 0, 17, data.appearance?.[name]?.color ?? data.symbolColor), planetNames[name]);
        members.append(member);
      }
      row.append(members);
      card.append(row);
    }
    groups.append(card);
  }
}
