import { formatAngle, planetNames, symbol } from './chart.js';
import { aspectLabel, pairFor } from './results.js';

const width = 1200;
const height = 1600;
const minimumCellWidth = 34;
const maxFullHeight = 12_000;
const compactMatrixWidth = 545;
const matrixLabelWidth = 100;
const matrixLabelSize = 14;
const matrixLabelLine = 16;
const matrixHeaderSize = 12;
const matrixHeaderLine = 14;
const imageColors = {
  light: { background: '#ffffff', ink: '#172840', muted: '#526078', edge: '#d9dfeb', hard: '#be3652', soft: '#315fa4' },
  dark: { background: '#121926', ink: '#e7edf8', muted: '#b6c6df', edge: '#617896', hard: '#ff9fb1', soft: '#9bc3ff' },
};

async function svgImage(node) {
  const source = new XMLSerializer().serializeToString(node);
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function wrap(context, text, maxWidth) {
  const lines = [];
  let current = '';
  for (const char of text) {
    if (current && context.measureText(current + char).width > maxWidth) {
      lines.push(current);
      current = '';
    }
    current += char;
  }
  if (current) lines.push(current);
  return lines;
}

function text(context, value, x, y, size, color, weight = 400) {
  context.font = `${weight} ${size}px system-ui, sans-serif`;
  context.fillStyle = color;
  context.fillText(String(value), x, y);
}

function rule(context, start, end, y, color) {
  context.strokeStyle = color;
  context.beginPath();
  context.moveTo(start, y);
  context.lineTo(end, y);
  context.stroke();
}

function matrixPlan(ctx, data, start, end, unit, banded = false) {
  ctx.font = `700 ${matrixLabelSize}px system-ui, sans-serif`;
  const rows = data.rows.slice(start).map((row, relative) => {
    const index = start + relative;
    const pairs = data.rows.slice(start, Math.min(index, end)).map(column => pairFor(data, row.name, column.name)[0]);
    const labelWidth = banded ? matrixLabelWidth : compactMatrixWidth - pairs.length * unit;
    const lines = wrap(ctx, planetNames[row.name], labelWidth - 12);
    return { pairs, lines, height: Math.max(banded ? 34 : unit, lines.length * matrixLabelLine + 8) };
  });
  ctx.font = `700 ${matrixHeaderSize}px system-ui, sans-serif`;
  const headers = banded ? data.rows.slice(start, end).map(row => wrap(ctx, planetNames[row.name], unit - 8)) : [];
  const headerHeight = banded ? Math.max(0, ...headers.map(lines => lines.length)) * matrixHeaderLine + 8 : 0;
  return { unit, start, end, rows, headers, headerHeight, inset: banded ? matrixLabelWidth : 0,
    height: rows.reduce((sum, row) => sum + row.height, 0) };
}

function drawMatrix(ctx, plan, x, y, colors) {
  const { unit, rows, headers, headerHeight, inset } = plan;
  ctx.textAlign = 'center';
  headers.forEach((lines, column) => {
    const labelX = x + inset + (column + .5) * unit;
    const baseline = y + headerHeight - (lines.length - 1) * matrixHeaderLine - 5;
    lines.forEach((line, index) => text(ctx, line, labelX, baseline + index * matrixHeaderLine, matrixHeaderSize, colors.ink, 700));
  });
  let top = y + headerHeight;
  for (const { pairs, lines, height } of rows) {
    ctx.textAlign = 'center';
    for (const [j, value] of pairs.entries()) {
      const left = x + inset + j * unit;
      ctx.strokeStyle = colors.edge;
      ctx.strokeRect(left + .5, top + .5, unit, height);
      if (!value) continue;
      const color = colors[value.kind];
      const weight = value.strength === 'tight' ? 700 : 400;
      text(ctx, formatAngle(value.angle), left + unit / 2, top + height / 2 - 1, 12, color, weight);
      text(ctx, `(${value.delta.toFixed(1)})`, left + unit / 2, top + height / 2 + 12, 11, color, weight);
    }
    ctx.textAlign = 'left';
    const labelX = x + (inset ? 0 : pairs.length * unit) + 6;
    const baseline = top + (height - (lines.length - 1) * matrixLabelLine) / 2 + 5;
    lines.forEach((line, index) => text(ctx, line, labelX, baseline + index * matrixLabelLine, matrixLabelSize, colors.ink, 700));
    top += height;
  }
  ctx.textAlign = 'left';
}

function positionPlan(ctx, rows) {
  ctx.font = '400 17px system-ui, sans-serif';
  return rows.map(row => {
    const lines = wrap(ctx, row.sabianText, 580);
    return { row, lines, height: Math.max(35, lines.length * 22 + 10) };
  });
}

function drawPositionRows(ctx, rows, icons, start, { ink, muted, edge }) {
  let y = start;
  text(ctx, '天体位置', 40, y, 27, ink, 700);
  y += 22;
  for (const { row, lines, height: rowHeight } of rows) {
    const size = 17;
    rule(ctx, 40, 1160, y, edge);
    ctx.drawImage(icons[row.name], 45, y + 7, 21, 21);
    text(ctx, planetNames[row.name], 78, y + 23, 18, ink, 700);
    text(ctx, `${row.sign} ${row.position}`, 168, y + 23, size, ink);
    text(ctx, `第${row.house}室${row.motion ? `・${row.motion}` : ''}`, 300, y + 23, size, muted);
    text(ctx, row.sabianDegree, 515, y + 23, size, muted);
    lines.forEach((line, index) => text(ctx, line, 570, y + 23 + index * 22, size, ink));
    y += rowHeight;
  }
  rule(ctx, 40, 1160, y, edge);
  return y + 47;
}

function drawHousePositions(ctx, positions, y, { ink, muted, edge }) {
  text(ctx, '軸・ハウスカスプの位置', 40, y, 27, ink, 700);
  for (const row of [0, 1, 2]) rule(ctx, 40, 1160, y + 11 + row * 27, edge);
  for (const [index, { name, sign, position }] of positions.entries()) {
    const x = 40 + (index % 8) * 140;
    const baseline = y + 30 + Math.floor(index / 8) * 27;
    text(ctx, name.replace('ハウス', '室'), x + 4, baseline, 13, ink, 700);
    text(ctx, `${sign} ${position}`, x + 50, baseline, 14, muted);
  }
}

function groupPlan(ctx, groups) {
  ctx.font = '400 15px system-ui, sans-serif';
  return groups.map(group => ({
    heading: group.heading,
    groups: group.groups.map(item => {
      let x = 0;
      let line = 0;
      const members = item.bodies.map(name => {
        const width = 30 + ctx.measureText(planetNames[name]).width;
        if (x && x + width > 295) { x = 0; line++; }
        const member = { name, x, line };
        x += width;
        return member;
      });
      return { ...item, members, height: 25 + 22 * line };
    }),
  }));
}

function drawGroups(ctx, groups, icons, start, { ink }) {
  text(ctx, '天体区分', 40, start, 27, ink, 700);
  let bottom = start;
  for (const [index, group] of groups.entries()) {
    const x = 40 + index * 380;
    text(ctx, group.heading, x, start + 31, 20, ink, 700);
    let y = start + 58;
    for (const item of group.groups) {
      text(ctx, `${item.name}  ${item.bodies.length}`, x, y, 16, ink);
      for (const member of item.members) {
        const left = x + 76 + member.x;
        const baseline = y + member.line * 22;
        ctx.drawImage(icons[member.name], left, baseline - 14, 15, 15);
        text(ctx, planetNames[member.name], left + 19, baseline, 15, ink);
      }
      y += item.height;
    }
    bottom = Math.max(y, bottom);
  }
  return bottom + 25;
}

function patternPlan(ctx, data, options) {
  if (!options.show) return [];
  ctx.font = '400 16px system-ui, sans-serif';
  return data.patterns.filter(item => options.types.has(item.name)).map(item => {
    const edges = item.edges.map(value =>
      `${planetNames[value.a.name]}–${planetNames[value.b.name]} ${aspectLabel(value)}`).join(' / ');
    return { item, lines: wrap(ctx, edges, 1120) };
  });
}

function drawPatterns(ctx, patterns, start, { ink, muted }) {
  let y = start;
  text(ctx, '複合アスペクト', 40, y, 27, ink, 700);
  y += 26;
  if (!patterns.length) {
    text(ctx, '成立した複合アスペクトはありません。', 40, y, 18, muted);
    return y + 24;
  }
  for (const { item, lines } of patterns) {
    text(ctx, `${item.name} · ${item.bodies.map(name => planetNames[name]).join('・')}`, 40, y, 19, ink, 700);
    y += 23;
    for (const line of lines) {
      text(ctx, line, 40, y, 16, muted);
      y += 21;
    }
    y += 10;
  }
  return y;
}

function canvas(w, h) {
  return Object.assign(document.createElement('canvas'), { width: w, height: h });
}

export function shareImagePlan(data, patternOptions, format = 'x') {
  const measure = canvas(1, 1).getContext('2d');
  const count = data.rows.length;
  const unit = Math.min(44, Math.floor((compactMatrixWidth - matrixLabelWidth) / Math.max(1, count - 1)));
  const banded = format === 'full' && unit < minimumCellWidth;
  const matrices = banded
    ? Array.from({ length: Math.ceil(count / 22) }, (_, i) =>
      matrixPlan(measure, data, i * 22, Math.min(count, (i + 1) * 22), 45, true))
    : [matrixPlan(measure, data, 0, count, unit)];
  const positions = positionPlan(measure, data.rows);
  const groups = groupPlan(measure, data.groups);
  const patterns = patternPlan(measure, data, patternOptions);
  const housePositionsY = banded
    ? 680 + matrices.reduce((sum, matrix) => sum + matrix.headerHeight + matrix.height + 56, 0)
    : Math.max(665, 166 + matrices[0].height);
  const positionY = housePositionsY + 96;
  const groupsY = positionY + 69 + positions.reduce((sum, row) => sum + row.height, 0);
  const patternsY = groupsY + 83 + Math.max(...groups.map(group =>
    group.groups.reduce((sum, item) => sum + item.height, 0)));
  const patternHeight = patterns.length ? 26 + patterns.reduce((sum, entry) => sum + 33 + entry.lines.length * 21, 0) : 50;
  const bottom = patternsY + (patternOptions.show ? patternHeight : 0) + 25;
  const fits = count > 0 && (format === 'x'
    ? unit >= minimumCellWidth && bottom <= height
    : bottom <= maxFullHeight);
  return { banded, matrices, positions, groups, patterns, housePositionsY, positionY, groupsY, patternsY, bottom, fits };
}

export async function makeShareImage(chart, data, patternOptions, { format = 'x', total = data.rows.length, theme = 'light' } = {}) {
  const plan = shareImagePlan(data, patternOptions, format);
  if (!plan.fits) throw new Error(format === 'x' ? 'X投稿用に収まるよう、天体を減らしてください。' : 'この結果は1枚のPNGに保存できる画像サイズを超えています。');
  const iconNames = data.rows.map(row => row.name);
  const colors = imageColors[theme === 'dark' ? 'dark' : 'light'];
  const { background, ink, muted, edge } = colors;
  const wheelNode = chart.cloneNode(true);
  wheelNode.setAttribute('width', '560');
  wheelNode.setAttribute('height', '560');
  const [wheel, ...images] = await Promise.all([
    svgImage(wheelNode),
    ...iconNames.map(name => svgImage(symbol(name, 0, 0, 24, data.appearance?.[name]?.color ?? data.symbolColor ?? ink))),
  ]);
  const icons = Object.fromEntries(iconNames.map((name, i) => [name, images[i]]));
  const layout = canvas(width, format === 'x' ? height : plan.bottom);
  const context = layout.getContext('2d');
  context.fillStyle = background;
  context.fillRect(0, 0, layout.width, layout.height);
  text(context, 'Tamascope', 40, 58, 35, ink, 700);
  if (total !== data.rows.length) {
    context.textAlign = 'right';
    text(context, `表示 ${data.rows.length}／${total}天体`, 1160, 56, 19, muted, 700);
    context.textAlign = 'left';
  }
  rule(context, 40, 1160, 77, edge);
  context.drawImage(wheel, plan.banded ? 324 : 40, 91, 552, 552);
  if (plan.banded) {
    let y = 665;
    for (const matrix of plan.matrices) {
      text(context, `アスペクト表 · ${matrix.start + 1}–${matrix.end}`, 40, y, 27, ink, 700);
      drawMatrix(context, matrix, 40, y + 18, colors);
      y += matrix.headerHeight + matrix.height + 56;
    }
  } else {
    text(context, 'アスペクト表', 615, 118, 27, ink, 700);
    drawMatrix(context, plan.matrices[0], 615, 136, colors);
  }
  drawHousePositions(context, data.housePositions, plan.housePositionsY, colors);
  drawPositionRows(context, plan.positions, icons, plan.positionY, colors);
  drawGroups(context, plan.groups, icons, plan.groupsY, colors);
  if (patternOptions.show) drawPatterns(context, plan.patterns, plan.patternsY, colors);

  const toPng = image => new Promise(resolve => image.toBlob(resolve, 'image/png'));
  const original = await toPng(layout);
  if (original && (format === 'full' || original.size <= 5_000_000)) return original;
  if (format === 'full') throw new Error('この端末では全件保存用のPNGを作成できませんでした。');

  for (const scale of [.85, .7, .55]) {
    const output = canvas(Math.round(width * scale), Math.round(height * scale));
    const painter = output.getContext('2d');
    painter.fillStyle = background;
    painter.fillRect(0, 0, output.width, output.height);
    painter.drawImage(layout, 0, 0, output.width, output.height);
    const blob = await toPng(output);
    if (blob && blob.size <= 5_000_000) return blob;
  }
  throw new Error('Xの投稿上限（5MB）に収まるPNGを生成できませんでした。');
}
