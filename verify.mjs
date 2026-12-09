import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const prefix = '/tamascope/';
const server = await preview({ base: prefix, preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.TAMASCOPE_BROWSER || 'msedge',
    headless: true,
  });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const asteroidRequests = [];
  await context.route('**/assets/se00433s-*.se1', route => {
    asteroidRequests.push(route.request().url());
    return route.continue();
  });
  const { port } = server.httpServer.address();
  const url = `http://127.0.0.1:${port}${prefix}`;
  const degraded = await browser.newContext();
  const delayed = await degraded.newPage();
  await delayed.addInitScript(() => {
    navigator.serviceWorker.register = () => Promise.reject(new Error('Test registration failure'));
  });
  let releaseFile;
  const waitForRelease = new Promise(resolve => { releaseFile = resolve; });
  await delayed.route('**/assets/sepl_18-*.se1', async route => {
    await waitForRelease;
    await route.continue();
  });
  await delayed.goto(url);
  await delayed.locator('#busy-label').getByText('天体暦を読み込み中').waitFor();
  assert.equal(await delayed.locator('#busy-overlay').isVisible(), true);
  assert.equal(await delayed.locator('main').evaluate(node => node.inert), true);
  releaseFile();
  await delayed.waitForFunction(() => !document.querySelector('#calculate').disabled);
  assert.equal(await delayed.locator('#status').isVisible(), false);
  assert.equal(await delayed.locator('#busy-overlay').isVisible(), false);
  assert.match(await delayed.locator('#offline-status').textContent(), /オンラインでは描画できます/);
  assert.equal(await delayed.locator('#calculate').isEnabled(), true);
  await delayed.route('**/assets/semo_18-*.se1', route => route.fulfill({ status: 503 }));
  await delayed.reload();
  await delayed.locator('#busy-label').getByText('惑星・月の天体暦を取得できません（HTTP 503）。', { exact: true }).waitFor();
  assert.equal(await delayed.locator('#busy-spinner').isVisible(), false);
  assert.equal(await delayed.locator('#busy-retry').isVisible(), true);
  await degraded.close();

  const status = page.locator('#status');
  const button = page.locator('#calculate');
  const result = page.locator('#result');
  const readCalculation = async () => {
    await button.click();
    await page.waitForFunction(() =>
      document.querySelector('#status').textContent === '計算完了' ||
      (!document.querySelector('#calculate').disabled && !document.querySelector('#result').textContent));
    assert.equal(await status.textContent(), '計算完了');
    return JSON.parse(await result.textContent());
  };

  const fixture = {
    year: '2000', month: '1', day: '1', hour: '21', minute: '0',
    latitudeDegrees: '35', latitudeMinutes: '41', longitudeDegrees: '139', longitudeMinutes: '42',
  };
  const enter = async (values = fixture) => {
    for (const [name, value] of Object.entries(values)) await page.locator(`[name="${name}"]`).fill(value);
  };
  await page.goto(url);
  await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  assert.equal(await page.locator('#busy-overlay').isVisible(), false);
  assert.equal(await page.locator('[name="year"]').inputValue(), '');
  const yearField = page.locator('[name="year"]');
  await yearField.focus();
  await page.keyboard.type('200');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'year');
  await page.keyboard.type('001012100');
  const dateInputs = page.locator('.calendar input, .time input');
  assert.deepEqual(await dateInputs.evaluateAll(nodes => nodes.map(node => node.value)), ['2000', '01', '01', '21', '00']);
  assert.deepEqual(await dateInputs.evaluateAll(nodes => nodes.map(node => node.maxLength)), [4, 2, 2, 2, 2]);
  assert(await dateInputs.evaluateAll(nodes => nodes.every(node => node.inputMode === 'numeric')));
  assert.equal(await page.evaluate(() => document.activeElement.name), 'minute');
  const prefecture = page.locator('#prefecture');
  const coordinateInputs = page.locator('.coordinates input');
  const coordinateValues = () => coordinateInputs.evaluateAll(inputs => inputs.map(input => input.value));
  assert.equal(await prefecture.locator('option').count(), 48);
  assert.equal(await prefecture.inputValue(), '');
  assert.deepEqual(await coordinateValues(), ['', '', '', '']);
  await prefecture.selectOption('東京都');
  assert.deepEqual(await coordinateValues(), ['35', '41', '139', '42']);
  await page.locator('[name="latitudeMinutes"]').fill('40');
  assert.equal(await prefecture.inputValue(), '');
  assert.deepEqual(await coordinateValues(), ['35', '40', '139', '42']);
  await prefecture.selectOption('沖縄県');
  assert.deepEqual(await coordinateValues(), ['26', '13', '127', '41']);
  await enter();
  const initial = await readCalculation();
  assert.equal(initial.version, '2.10.04');
  assert.equal(Object.keys(initial.positions).length, 10);
  assert.equal(initial.system, 'P');
  const motionCell = name => page.locator('#positions tbody tr')
    .filter({ has: page.getByRole('cell', { name, exact: true }) }).locator('td').nth(5);
  for (const [month, day, hour, retrograde, label] of [
    ['1', '1', '12', false, ''],
    ['1', '10', '12', false, '留（逆行開始）'],
    ['1', '11', '08', true, '留（逆行開始）'],
    ['1', '20', '12', true, '逆行'],
    ['4', '1', '12', true, '留（逆行終了）'],
    ['4', '2', '08', false, '留（逆行終了）'],
  ]) {
    await enter({ ...fixture, year: '2027', month, day, hour });
    const chart = await readCalculation();
    assert.equal(chart.retrogrades.Mars, retrograde);
    assert.equal(await motionCell('火星').textContent(), label);
    assert.equal(await motionCell('太陽').textContent(), '');
    assert.equal(await motionCell('月').textContent(), '');
  }
  await enter();
  await enter({ year: '0001' });
  assert.equal((await readCalculation()).input.year, 1);
  await enter({ year: '9999' });
  assert.equal((await readCalculation()).input.year, 9999);
  await enter({ year: '0000' });
  await button.click();
  await status.getByText('入力・計算エラー').waitFor();
  assert.match(await page.locator('#error').textContent(), /年は1〜9999/);
  await enter();
  await readCalculation();
  assert.doesNotMatch(await page.locator('#chart-context').textContent(), /UTC/);
  await page.locator('#offset').selectOption('0');
  await readCalculation();
  assert.match(await page.locator('#chart-context').textContent(), /21:00 UTC\+00:00/);
  await page.locator('#offset').selectOption('9');
  await readCalculation();
  assert.match(await page.locator('#chart-context').textContent(), /緯度 35°41' \/ 経度 139°42'/);
  assert.equal(await page.locator('#chart > circle').first().getAttribute('fill'), '#ffffff');
  for (const system of Object.values(initial.houses)) {
    assert.equal(system.cusps.length, 12);
    assert([system.ascendant, system.midheaven, ...system.cusps].every(Number.isFinite));
  }
  assert.equal(await page.locator('#chart [data-body]').count(), 12);
  assert.equal(await page.locator('#chart [data-sign]').count(), 12);
  const placement = await page.locator('#chart').evaluate(wheel => {
    const rim = Number(wheel.querySelectorAll(':scope > g > circle')[1].getAttribute('r'));
    const axis = [...wheel.querySelectorAll('[data-body]')].filter(body => ['ASC', 'MC', 'DSC', 'IC'].includes(body.dataset.body));
    const atOuterEdge = axis.every(body => {
      const radius = Math.hypot(Number(body.dataset.x) - 280, Number(body.dataset.y) - 280);
      const size = Number(body.querySelector(':scope > svg').getAttribute('width'));
      return !body.querySelector(':scope > circle') && Math.abs(radius + size / 2 - (rim - 2)) < 1e-8;
    });
    const rulersClockwise = [...wheel.querySelectorAll('[data-sign]')].every(sign => {
      const ruler = wheel.querySelector(`[data-ruler-for="${sign.dataset.sign}"]`);
      const getCenter = node => ['x', 'y'].map(axis =>
        Number(node.getAttribute(axis)) + Number(node.getAttribute('width')) / 2 - 280);
      const [sx, sy] = getCenter(sign);
      const [rx, ry] = getCenter(ruler);
      const angle = Math.atan2(sx * ry - sy * rx, sx * rx + sy * ry) * 180 / Math.PI;
      return Math.abs(Math.hypot(sx, sy) - Math.hypot(rx, ry)) < 1e-8 &&
        Math.abs(angle - 7) < 1e-8 && Number(sign.getAttribute('width')) === 27 &&
        Number(ruler.getAttribute('width')) === 26 && Number(ruler.querySelector('svg').getAttribute('width')) === 18;
    });
    const houseRadius = Number(wheel.querySelector('[data-aspect-ring]').getAttribute('r')) + 13;
    const bodiesOutsideNumbers = [...wheel.querySelectorAll('[data-body] > circle')].every(body =>
      Math.hypot(Number(body.getAttribute('cx')) - 280, Number(body.getAttribute('cy')) - 280) -
        Number(body.getAttribute('r')) - houseRadius >= 13.99);
    return { axes: axis.length, atOuterEdge, rulersClockwise, bodiesOutsideNumbers };
  });
  assert.deepEqual(placement, { axes: 2, atOuterEdge: true, rulersClockwise: true, bodiesOutsideNumbers: true });
  assert.equal(await page.locator('#positions tbody tr').count(), 10);
  assert.equal(await page.locator('#positions table').evaluate(node => getComputedStyle(node).display), 'block');
  const housePositions = page.locator('#house-positions tbody tr');
  assert.equal(await housePositions.count(), 16);
  assert.deepEqual(await housePositions.locator('th').allTextContents(),
    ['ASC', 'MC', 'DSC', 'IC', ...Array.from({ length: 12 }, (_, index) => `第${index + 1}ハウス`)]);
  assert.deepEqual(await housePositions.nth(0).locator('td').allTextContents(), await housePositions.nth(4).locator('td').allTextContents());
  const sunRuler = page.locator('#chart [data-ruler="Sun"]');
  const aspectLines = page.locator('#chart [data-aspect-line]');
  const lineOpacities = await aspectLines.evaluateAll(nodes => nodes.map(node => node.getAttribute('stroke-opacity')));
  await sunRuler.tap();
  assert.equal(await page.locator('#chart [data-body="Sun"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#chart [data-body="Sun"]').getAttribute('opacity'), '1');
  assert(await page.locator('#chart [data-body]:not([data-body="Sun"])').evaluateAll(nodes =>
    nodes.every(node => node.getAttribute('opacity') === '0.28')));
  assert.equal(await sunRuler.evaluate(node => getComputedStyle(node).outlineStyle), 'none');
  assert.equal(await page.locator('#chart [data-separation]').count(), 0);
  assert.deepEqual(await aspectLines.evaluateAll(nodes => nodes.map(node => node.getAttribute('stroke-opacity'))), lineOpacities);
  await sunRuler.tap();
  assert.equal(await page.locator('#chart [data-body="Sun"]').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#aspect-table tbody tr').count(), 10);
  assert.equal(await page.locator('#groups .group-card').count(), 3);
  assert.equal(await page.locator('#groups .group-member').count(), 30);
  assert.equal(await page.locator('#groups .group-member').filter({ hasText: '太陽' }).count(), 3);
  const chartRegion = page.locator('.chart-display');
  await page.evaluate(() => window.scrollTo(0, document.querySelector('#positions').getBoundingClientRect().top + window.scrollY));
  const chartBounds = await chartRegion.evaluate(node => ({
    top: node.getBoundingClientRect().top, height: node.getBoundingClientRect().height, viewport: innerHeight,
  }));
  assert(Math.abs(chartBounds.top) < 1 && chartBounds.height <= chartBounds.viewport / 2, JSON.stringify(chartBounds));
  assert.match(await chartRegion.evaluate(node => getComputedStyle(node).getPropertyValue('--wheel-height')), /50svh/);
  for (const region of await page.locator('.workspace .region:visible').all()) {
    const summary = region.locator(':scope > summary');
    assert.equal(await summary.evaluate(node => getComputedStyle(node).whiteSpace), 'nowrap');
    await summary.click();
    assert.equal(await region.getAttribute('open'), null);
    await summary.click();
    assert.notEqual(await region.getAttribute('open'), null);
  }
  const matrix = page.locator('#aspect-table');
  assert.equal(await matrix.locator('thead, tbody th').count(), 0);
  assert(await matrix.locator('table').evaluate(table => {
    const style = getComputedStyle(table);
    if (style.borderCollapse !== 'separate' || style.borderSpacing !== '0px') return false;
    const rows = [...table.tBodies[0].rows];
    return rows.every((row, rowIndex) => [...row.cells].every((cell, index) => {
      const border = getComputedStyle(cell);
      if (cell.classList.contains('diagonal')) {
        return [border.borderTopWidth, border.borderRightWidth, border.borderBottomWidth, border.borderLeftWidth]
          .every(width => width === '0px');
      }
      return border.borderTopWidth === '1px' && border.borderLeftWidth === '1px' &&
        border.borderRightWidth === '0px' &&
        (border.boxShadow !== 'none') === (index === row.cells.length - 2) &&
        border.borderBottomWidth === (rowIndex === rows.length - 1 ? '1px' : '0px');
    }));
  }));
  await page.setViewportSize({ width: 320, height: 640 });
  const matrixSide = page.locator('.matrix-side');
  const rightPinned = matrixSide.locator('.matrix-pinned-right button:not([data-offscreen])');
  const rightLabel = matrixSide.getByRole('button', { name: '冥王星', exact: true });
  await rightLabel.waitFor();
  const sideAlignment = await matrix.evaluate(node => {
    const label = node.nextElementSibling.querySelector('.matrix-pinned-right button:last-child').getBoundingClientRect();
    const originalRow = node.querySelector('tbody tr:last-child').getBoundingClientRect();
    const right = node.getBoundingClientRect().left + node.clientLeft + node.clientWidth;
    return [label.right - right, label.top - originalRow.top];
  });
  assert(sideAlignment.every(delta => Math.abs(delta) < 1), JSON.stringify(sideAlignment));
  const initialRightBox = await rightLabel.boundingBox();
  for (const left of [12, 28, 48, 0]) {
    await matrix.evaluate((node, x) => { node.scrollLeft = x; }, left);
    const box = await rightLabel.boundingBox();
    assert.equal(box.x, initialRightBox.x);
    assert.equal(box.width, initialRightBox.width);
  }
  const sideWidths = await rightPinned.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
  assert(sideWidths.length > 1 && sideWidths.every(width => width === sideWidths[0]) && sideWidths[0] < 90);
  const mixedSideWidths = await matrix.evaluate(node => {
    const label = node.querySelector('tbody tr:last-child .diagonal span');
    label.textContent = 'パート・オブ・フォーチュン（昼夜切替式）';
    node.dispatchEvent(new Event('scroll'));
    const widths = [...node.nextElementSibling.querySelectorAll('.matrix-pinned-right button:not([data-offscreen])')]
      .map(heading => heading.getBoundingClientRect().width);
    return widths;
  });
  assert(mixedSideWidths.length > 1 && mixedSideWidths[0] > sideWidths[0] &&
    mixedSideWidths.every(width => width === mixedSideWidths[0] && width <= 80));
  const longRightLabel = matrixSide.getByRole('button', { name: 'パート・オブ・フォーチュン（昼夜切替式）', exact: true });
  assert(await longRightLabel.evaluate(node => node.scrollWidth > node.clientWidth &&
    getComputedStyle(node).textOverflow === 'ellipsis'));
  await longRightLabel.tap();
  await matrixSide.locator('.matrix-full-name').getByText('パート・オブ・フォーチュン（昼夜切替式）', { exact: true }).waitFor();
  await matrixSide.locator('.matrix-full-name').waitFor({ state: 'hidden' });
  await matrix.evaluate(node => {
    node.querySelector('tbody tr:last-child .diagonal span').textContent = '冥王星';
    node.dispatchEvent(new Event('scroll'));
  });
  await matrix.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await rightLabel.waitFor({ state: 'hidden' });
  const longName = 'パート・オブ・フォーチュン（昼夜切替式）';
  await matrix.evaluate((node, name) => {
    node.style.maxHeight = '140px';
    node.scrollLeft = 0;
    const label = node.querySelectorAll('.diagonal span')[2];
    label.textContent = name;
    node.scrollTop = label.getBoundingClientRect().top - node.getBoundingClientRect().top + 2;
    node.scrollLeft = 48;
  }, longName);
  const pinned = matrix.locator('.matrix-pinned-row span:not([hidden])');
  await pinned.getByText(longName, { exact: true }).waitFor();
  assert.deepEqual(await pinned.allTextContents(), ['太陽', '月', longName]);
  assert(await matrix.evaluate(node => {
    const viewport = node.getBoundingClientRect();
    const columns = node.querySelector('tbody tr:last-child').cells;
    const headings = [...node.querySelectorAll('.matrix-pinned-row span:not([hidden])')];
    const height = headings.at(-1).getBoundingClientRect().height;
    const alignedHeaders = height > 24 && headings.every((heading, index) => {
      const fixed = heading.getBoundingClientRect();
      const column = columns[index].getBoundingClientRect();
      return fixed.height === height && Math.abs(fixed.top - viewport.top) < 1 &&
        Math.abs(fixed.left - column.left) < 1 && Math.abs(fixed.right - column.right) < 1;
    });
    const label = node.querySelectorAll('.diagonal span')[2];
    const samples = [...node.querySelectorAll('tbody tr')].slice(3).map(row =>
      row.firstElementChild.getBoundingClientRect().width);
    return alignedHeaders && label.scrollWidth <= label.clientWidth &&
      label.getBoundingClientRect().height > 20 && samples.every(width => width === samples[0]);
  }));
  await matrix.evaluate(node => {
    node.scrollLeft = 0;
    node.scrollTop = node.scrollHeight;
  });
  await pinned.getByText('土星', { exact: true }).waitFor({ state: 'attached' });
  const topNames = await pinned.allTextContents();
  assert((await rightPinned.allTextContents()).every(name => !topNames.includes(name)));
  await matrix.evaluate(node => {
    node.scrollTo(0, 0);
    node.style.removeProperty('max-height');
    node.querySelectorAll('.diagonal span')[2].textContent = '水星';
  });
  await pinned.first().waitFor({ state: 'hidden' });
  for (const viewport of [{ width: 820, height: 1180 }, { width: 1366, height: 1024 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => window.scrollTo(0, document.querySelector('#positions').getBoundingClientRect().top + window.scrollY));
    const tabletChart = await chartRegion.evaluate(node => {
      const { top, height } = node.getBoundingClientRect();
      return { top, height, viewport: innerHeight, position: getComputedStyle(node).position };
    });
    assert(tabletChart.position === 'sticky' && Math.abs(tabletChart.top) < 1 &&
      tabletChart.height <= tabletChart.viewport / 2, JSON.stringify(tabletChart));
    assert.equal(await page.locator('#positions table').evaluate(node => getComputedStyle(node).display), 'table');
    if (viewport.width === 820) {
      assert(tabletChart.height <= viewport.height * .38);
      assert.match(await chartRegion.evaluate(node => getComputedStyle(node).getPropertyValue('--wheel-height')), /38svh/);
      const columns = await page.locator('.input-fields > fieldset').evaluateAll(nodes =>
        nodes.map(node => node.getBoundingClientRect().left));
      assert(columns[1] > columns[0]);
      const wheel = page.locator('#wheel-wrap');
      await wheel.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const touch = (identifier, shift) => new Touch({ identifier, target: node,
          clientX: rect.left + rect.width / 2 + shift, clientY: rect.top + rect.height / 2 });
        node.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(1, -35), touch(2, 35)] }));
        node.dispatchEvent(new TouchEvent('touchmove', { cancelable: true, touches: [touch(1, -75), touch(2, 75)] }));
        node.dispatchEvent(new TouchEvent('touchend'));
      });
      assert(await wheel.evaluate(node => node.classList.contains('pinch-zoomed') &&
        node.scrollWidth > node.clientWidth && node.scrollHeight > node.clientHeight && node.scrollLeft > 0));
      const beforeSwipe = await wheel.evaluate(node => node.scrollLeft);
      const wheelBounds = await wheel.boundingBox();
      const widthBeforeSwipe = await page.locator('#chart').evaluate(node => node.getBoundingClientRect().width);
      const touchSession = await context.newCDPSession(page);
      const y = wheelBounds.y + wheelBounds.height / 2;
      const x = wheelBounds.x + wheelBounds.width / 2;
      await touchSession.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (const shift of [20, 50, 80]) {
        await touchSession.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - shift, y }] });
      }
      await touchSession.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touchSession.detach();
      await page.waitForFunction(left => document.querySelector('#wheel-wrap').scrollLeft > left + 10, beforeSwipe);
      assert.equal(await page.locator('#chart').evaluate(node => node.getBoundingClientRect().width), widthBeforeSwipe);
      assert.equal((await wheel.boundingBox()).height, wheelBounds.height);
      await page.locator('#expand-chart').click();
      assert.equal(await wheel.evaluate(node => node.classList.contains('pinch-zoomed')), false);
    }
    await matrix.evaluate(node => {
      node.style.maxHeight = '140px';
      node.scrollTop = 70;
    });
    await pinned.first().waitFor();
    assert.equal(await matrixSide.evaluate(node => getComputedStyle(node).display), 'block');
    await matrix.evaluate(node => {
      node.scrollTop = 0;
      node.style.removeProperty('max-height');
    });
  }
  await page.setViewportSize({ width: 1440, height: 840 });
  assert.equal(await chartRegion.evaluate(node => getComputedStyle(node).position), 'static');
  assert.equal(await matrix.locator('thead').isVisible(), false);
  assert.equal(await matrix.locator('tbody th').first().isVisible(), false);
  assert.equal(await matrix.locator('.diagonal').count(), 10);
  const borders = await matrix.locator('tbody tr:not(:first-child) td:nth-last-child(2)').evaluateAll(nodes =>
    nodes.map(node => getComputedStyle(node).borderTopWidth));
  assert.deepEqual(borders, Array(9).fill('1px'));
  const aligned = await matrix.locator('tbody tr').evaluateAll(rows => rows.slice(2).every((row, index) => {
    const previous = [...rows[index + 1].querySelectorAll('td:not(.diagonal)')].map(cell => cell.getBoundingClientRect());
    const current = [...row.querySelectorAll('td:not(.diagonal)')].map(cell => cell.getBoundingClientRect());
    return previous.every((cell, column) =>
      cell.left === current[column].left && cell.right === current[column].right &&
      cell.bottom === current[column].top && current[column].top === current.at(-1).top);
  }));
  assert.equal(aligned, true);
  const nearest = matrix.getByRole('button', { name: '水星と月のアスペクト', exact: true });
  assert.equal(await nearest.locator('span').count(), 1);
  assert.deepEqual(await nearest.locator('span div').allTextContents(), ['51.4', '(2.9)']);
  if (process.env.TAMASCOPE_MATRIX_PNG) await matrix.screenshot({ path: process.env.TAMASCOPE_MATRIX_PNG });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.aspect-cell').first().click();
  assert.equal(await page.locator('#aspect-dialog').isVisible(), true);
  assert.equal(await page.locator('#aspect-dialog .aspect-dialog-content p').count() >= 3, true);
  await page.locator('#aspect-dialog button').click();
  await page.locator('#chart [data-body="Sun"]').tap();
  assert.equal((await page.locator('#selection strong').textContent()).trim(), '太陽');
  const labels = await page.locator('#chart [data-separation]').allTextContents();
  assert(labels.length > 0 && labels.every(value => /^\d+(?:\.[1-9])?°$/.test(value)));
  const incorrectLabels = await page.evaluate(() => {
    const root = document.querySelector('#chart');
    const names = Array.from(root.querySelectorAll('[data-body]'), node => node.dataset.body);
    const mismatches = [];
    for (const name of names) {
      const trigger = root.querySelector(`[data-body="${name}"]`);
      if (trigger.getAttribute('aria-pressed') === 'false') trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const lastSymbol = root.querySelectorAll('[data-body]')[names.length - 1];
      for (const item of root.querySelectorAll('[data-separation]')) {
        const body = root.querySelector(`[data-body="${item.dataset.for}"]`);
        const directlyBelow = Number(item.getAttribute('x')) === Number(body.dataset.x) &&
          Number(item.getAttribute('y')) === Number(body.dataset.y) + 23;
        const inFront = lastSymbol.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING;
        if (!directlyBelow || !inFront) mismatches.push([name, item.dataset.for]);
      }
    }
    root.querySelector('[data-body="Sun"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return mismatches;
  });
  assert.deepEqual(incorrectLabels, []);
  await page.locator('#tap-data').selectOption('detail');
  assert.match(await page.locator('#selection').textContent(), /山羊座/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator('[name="day"]').fill('2');
  for (const system of ['C', 'R', 'K', 'solar', 'solarSign']) {
    await page.locator('#house').selectOption(system);
    await page.waitForFunction(code => JSON.parse(document.querySelector('#result').textContent).system === code, system);
    const updated = JSON.parse(await result.textContent());
    assert.equal(updated.system, system);
    assert.equal(updated.input.day, 1);
    assert.equal(updated.houses[system].cusps.length, 12);
    const { cusps, ascendant } = updated.houses[system];
    const origin = ['solar', 'solarSign'].includes(system) ? cusps[0] : ascendant;
    const lines = await page.locator('#chart [data-house-cusp]').evaluateAll(nodes => nodes.map(node => ({
      house: Number(node.dataset.houseCusp),
      start: ['x1', 'y1'].map(key => Number(node.getAttribute(key)) - 280),
      end: ['x2', 'y2'].map(key => Number(node.getAttribute(key)) - 280),
    })));
    assert.equal(lines.length, 12);
    const guide = page.locator('#chart [data-asc-guide]');
    assert.equal(await guide.count(), system === 'C' ? 1 : 0);
    if (system === 'C') {
      const [x1, y1, x2, y2] = await guide.evaluate(node =>
        ['x1', 'y1', 'x2', 'y2'].map(name => Number(node.getAttribute(name))));
      assert.equal(y1, 280);
      assert.equal(y2, 280);
      assert(Math.abs(280 - x1 - Math.hypot(...lines[0].end)) < 1e-8);
      assert(Math.abs(280 - x2 - (Math.hypot(...lines[0].start) + Math.hypot(...lines[0].end)) / 2) < 1e-8);
      assert.equal(await guide.getAttribute('stroke-dasharray'), '2 3');
    }
    for (const { house, start, end } of lines) {
      assert(Math.hypot(...end) > Math.hypot(...start));
      const angle = (cusps[house - 1] - origin) * Math.PI / 180;
      for (const [x, y] of [start, end]) {
        const radius = Math.hypot(x, y);
        assert(Math.hypot(x / radius + Math.cos(angle), y / radius - Math.sin(angle)) < 1e-8);
      }
    }
    if (system === 'solar') {
      assert(Math.abs(origin - updated.positions.Sun) < 1e-8);
      const sunOnLeft = node => Number(node.dataset.x) < 280 && Math.abs(Number(node.dataset.y) - 280) < 1e-8;
      assert(await page.locator('#chart [data-body="Sun"]').evaluate(sunOnLeft));
      await page.locator('#save-image').click();
      assert(await page.locator('#export-preview [data-body="Sun"]').evaluate(sunOnLeft));
      await page.locator('#export-close').click();
    }
    if (system === 'C') {
      assert.notEqual(updated.houses.C.cusps[0], updated.houses.C.ascendant);
      assert.notEqual(updated.houses.C.cusps[1], initial.houses.P.cusps[1]);
      assert.notDeepEqual(await housePositions.nth(0).locator('td').allTextContents(), await housePositions.nth(4).locator('td').allTextContents());
    }
  }
  await page.locator('#house').selectOption('P');
  await page.waitForFunction(() => JSON.parse(document.querySelector('#result').textContent).system === 'P');
  await enter({ latitudeDegrees: '75' });
  await button.click();
  await status.getByText('入力・計算エラー').waitFor();
  assert.match(await page.locator('#error').textContent(), /ハウス方式/);
  assert.deepEqual(JSON.parse(await result.textContent()), initial);
  await page.locator('#house').selectOption('C');
  let reversedCampanus;
  for (const hour of ['0', '6', '12', '18']) {
    await enter({ hour });
    const calculation = await readCalculation();
    const { cusps, ascendant } = calculation.houses.C;
    assert.notEqual(cusps[0], ascendant);
    const forward = (cusps[1] - cusps[0] + 360) % 360;
    if (forward > 180) {
      reversedCampanus = forward;
      const label = page.locator('#chart [data-house-number]').first();
      assert(Number(await label.getAttribute('x')) < 280);
      break;
    }
  }
  assert(reversedCampanus, 'Campanus sample with clockwise houses above the polar circle');
  await enter({ year: '1987', month: '2', day: '5', hour: '21', minute: '15',
    longitudeDegrees: '135', longitudeMinutes: '0', latitudeDegrees: '35', latitudeMinutes: '0' });
  const referenceCampanus = (await readCalculation()).houses.C;
  const referenceCusps = [167.9601, 198.5460, 228.9731, 258.8144, 288.2380, 317.8109,
    347.9601, 18.5460, 48.9731, 78.8144, 108.2380, 137.8109];
  for (const [index, cusp] of referenceCampanus.cusps.entries()) {
    assert(Math.abs(cusp - referenceCusps[index]) < .04, `reference Campanus cusp ${index + 1}: ${cusp}`);
  }
  await page.locator('#house').selectOption('P');
  await enter();
  await enter({ latitudeDegrees: '-0', latitudeMinutes: '30', longitudeDegrees: '-0', longitudeMinutes: '30' });
  const signed = await readCalculation();
  assert.equal(signed.input.latitude, -.5);
  assert.equal(signed.input.longitude, -.5);
  await enter();

  const cachedAsteroid = () => page.evaluate(async () =>
    (await (await caches.open('tamascope-data-v1')).keys()).length);
  assert.equal(await cachedAsteroid(), 0);
  assert.equal(asteroidRequests.length, 0);
  const settings = page.locator('#body-dialog');
  const search = page.locator('#body-search');
  const pick = async (query, value, checked = true) => {
    await search.fill(query);
    await settings.locator(`input[value="${value}"]`).first().setChecked(checked);
  };
  await page.locator('#body-settings').click();
  await settings.waitFor();
  await settings.locator('#body-selected summary').click();
  await page.setViewportSize({ width: 390, height: 420 });
  const scrollState = await settings.evaluate(dialog => {
    const containers = [dialog, ...dialog.querySelectorAll('*')].filter(node =>
      node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY));
    const close = dialog.querySelector('form button');
    const before = close.getBoundingClientRect().top;
    const area = dialog.querySelector('#body-settings-scroll');
    area.scrollTop = area.scrollHeight;
    const footerFixed = close.getBoundingClientRect().top === before && close.getBoundingClientRect().bottom <= innerHeight;
    area.scrollTop = 0;
    return { ids: containers.map(node => node.id), footerFixed };
  });
  assert.deepEqual(scrollState, { ids: ['body-settings-scroll'], footerFixed: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const suggestions = settings.locator('#body-search-suggestions');
  await search.fill('433');
  await suggestions.getByRole('option', { name: /エロス/ }).tap();
  assert.equal(await search.inputValue(), 'エロス');
  assert.equal(await suggestions.isVisible(), false);
  await search.fill('ムーサ');
  await search.press('ArrowDown');
  assert.match(await suggestions.locator('[aria-selected="true"]').textContent(), /ムーサ9柱/);
  await search.press('Enter');
  assert.equal(await search.inputValue(), 'ムーサ9柱');
  assert.equal(await settings.locator('[data-category="musa"] .body-choice input').count(), 9);
  await search.fill('Ceres');
  await search.press('Escape');
  assert.equal(await suggestions.isVisible(), false);
  assert.equal(await settings.isVisible(), true);
  await search.fill('');
  const categories = page.locator('#body-category');
  await categories.selectOption('big4');
  const four = settings.locator('[data-category="big4"]');
  assert.equal(await four.locator('.body-choice input').count(), 4);
  const big4 = four.locator('[data-category-check]');
  await big4.check();
  assert.equal(await four.locator('.body-choice input:checked').count(), 4);
  await four.locator('input[value="Ceres"]').uncheck();
  assert.equal(await big4.evaluate(node => node.indeterminate), true);
  await big4.check();
  await big4.uncheck();
  assert.equal(await four.locator('.body-choice input:checked').count(), 0);
  await categories.selectOption('');
  await search.fill('ムーサ9柱');
  assert.equal(await settings.locator('[data-category="musa"] .body-choice input').count(), 9);
  assert.equal(await settings.locator('fieldset[data-category]').count(), 1);
  await search.fill('');
  const centaur = settings.locator('[data-category="centaur"]');
  const minor = settings.locator('[data-category="minor7"]');
  await centaur.locator('[data-category-check]').check();
  assert.equal(await minor.locator('input[value="Pholus"]').isChecked(), true);
  assert.equal(await minor.locator('[data-category-check]').evaluate(node => node.indeterminate), true);
  await centaur.locator('[data-category-check]').uncheck();
  assert.equal(await minor.locator('input[value="Pholus"]').isChecked(), false);
  await pick('太陽', 'Sun', false);
  await pick('DSC', 'DSC');
  await pick('ドラゴンヘッド', 'MeanNode');
  await pick('ドラゴンヘッド', 'TrueNode');
  await pick('ドラゴンテイル', 'MeanTail');
  await pick('ドラゴンテイル', 'TrueTail');
  await pick('バーテックス', 'Vertex');
  await pick('フォーチュン', 'PartOfFortuneDayNight');
  await pick('51', 'Pholus');
  await pick('51', 'Pholus', false);
  await pick('433', 'Eros');
  assert.match(await settings.locator('.body-choice').textContent(), /未取得.*KB/);
  await pick('Ceres', 'Ceres');
  await pick('プシケ', 'Psyche');
  await settings.getByRole('button', { name: '閉じる' }).click();
  await page.waitForFunction(() => {
    const { positions } = JSON.parse(document.querySelector('#result').textContent);
    return positions.MeanNode !== undefined && positions.Sun === undefined;
  });
  const pending = JSON.parse(await result.textContent());
  assert.equal(pending.positions.Eros, undefined);
  assert(Number.isFinite(pending.positions.Vertex));
  assert(Number.isFinite(pending.positions.PartOfFortuneDayNight));
  assert(Math.abs(Math.abs(pending.positions.MeanNode - pending.positions.MeanTail) - 180) < 1e-9);
  for (const name of ['MeanNode', 'MeanTail', 'TrueNode', 'TrueTail']) {
    assert.equal(await page.locator(`#chart [data-body="${name}"] svg text`).count(), 0);
  }
  assert.equal(await page.locator('#chart [data-body="TrueNode"] svg path').first().getAttribute('transform'), null);
  assert.equal(await page.locator('#chart [data-body="TrueTail"] svg path').first().getAttribute('transform'),
    'translate(0 24.0824491) scale(1 -1)');
  assert.equal(await page.locator('#chart [data-body="DSC"]').count(), 1);
  assert.equal(await page.locator('#chart [data-body="Sun"]').count(), 0);
  assert.equal(await cachedAsteroid(), 0);
  await page.locator('#body-settings').click();
  await pick('太陽', 'Sun');
  await pick('DSC', 'DSC', false);
  await pick('ドラゴンヘッド', 'MeanNode', false);
  await pick('ドラゴンヘッド', 'TrueNode', false);
  await pick('ドラゴンテイル', 'MeanTail', false);
  await pick('ドラゴンテイル', 'TrueTail', false);
  await pick('バーテックス', 'Vertex', false);
  await pick('フォーチュン', 'PartOfFortuneDayNight', false);
  await settings.getByRole('button', { name: '閉じる' }).click();
  await button.waitFor({ state: 'visible' });
  await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
  const expanded = await readCalculation();
  for (const name of ['Eros', 'Ceres', 'Psyche']) assert(Number.isFinite(expanded.positions[name]), name);
  assert.equal(await cachedAsteroid(), 3);

  const offlineResponses = [];
  page.on('response', response => offlineResponses.push(response));
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
  await page.locator('#body-settings').click();
  await search.fill('エロス');
  assert.equal(await settings.locator('input[value="Eros"]').isChecked(), true);
  await search.fill('Astraea');
  assert.equal(await settings.locator('input[value="Astraea"]').count(), 0);
  await settings.getByRole('button', { name: '閉じる' }).click();
  assert.equal(await page.locator('[name="year"]').inputValue(), '');

  await prefecture.selectOption('東京都');
  assert.deepEqual(await coordinateValues(), ['35', '41', '139', '42']);
  await enter();
  assert.deepEqual(await readCalculation(), expanded);
  assert.equal(await page.locator('#positions tbody tr').count(), 13);
  assert.equal(await page.locator('#chart [data-body="ASC"] text').textContent().then(value => value.trim()), 'ASC');
  const patternButton = page.locator('#patterns .pattern-button').first();
  await patternButton.click();
  assert.equal(await patternButton.getAttribute('aria-pressed'), 'true');
  await patternButton.click();
  assert.equal(await patternButton.getAttribute('aria-pressed'), 'false');
  const savePng = async type => {
    const expectedHouseTable = await housePositions.evaluateAll(rows => rows.flatMap(row => {
      const [name, sign, position] = [...row.cells].map(cell => cell.textContent);
      return [name.replace('ハウス', '室'), `${sign} ${position}`];
    }));
    await page.evaluate(() => {
      const prototype = CanvasRenderingContext2D.prototype;
      const draw = prototype.fillText;
      const border = prototype.strokeRect;
      window.pngText = [];
      window.pngCells = [];
      prototype.fillText = function (text, x, y) {
        const metric = this.measureText(String(text));
        window.pngText.push({ text: String(text), left: x - metric.actualBoundingBoxLeft,
          right: x + metric.actualBoundingBoxRight, top: y - metric.actualBoundingBoxAscent,
          bottom: y + metric.actualBoundingBoxDescent });
        return draw.call(this, text, x, y);
      };
      prototype.strokeRect = function (x, y, width, height) {
        window.pngCells.push({ left: x, right: x + width, top: y, bottom: y + height });
        return border.call(this, x, y, width, height);
      };
      window.finishPngText = () => {
        prototype.fillText = draw;
        prototype.strokeRect = border;
        return { drawn: window.pngText, cells: window.pngCells };
      };
    });
    const downloading = page.waitForEvent('download');
    await page.locator('#export-download').click();
    const download = await downloading.catch(async error => {
      throw new Error(await page.locator('#export-progress').textContent(), { cause: error });
    });
    assert.equal(download.suggestedFilename(), `tamascope-${type}.png`);
    const png = await readFile(await download.path());
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    const { drawn, cells } = await page.evaluate(() => window.finishPngText());
    const heading = drawn.findIndex(item => item.text === '軸・ハウスカスプの位置');
    assert(heading >= 0);
    assert.deepEqual(drawn.slice(heading + 1, heading + 33).map(item => item.text), expectedHouseTable);
    const start = drawn.findIndex(item => item.text.startsWith('アスペクト表'));
    assert(start >= 0);
    const matrixLabels = drawn.slice(start + 1, heading).filter(item => !/^(?:アスペクト表|\(?\d)/.test(item.text));
    for (const label of matrixLabels) {
      assert(label.left >= 39 && label.right <= 1161, JSON.stringify(label));
      assert(!cells.some(cell => label.left < cell.right && label.right > cell.left &&
        label.top < cell.bottom && label.bottom > cell.top), JSON.stringify(label));
    }
    return { download, png, matrixLabels: matrixLabels.map(label => label.text) };
  };
  const pngTheme = png => page.evaluate(async encoded => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), char => char.charCodeAt(0))], { type: 'image/png' }));
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data: pixels } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let darkWheel = false;
    let lightTableInk = false;
    for (let i = 0; i < pixels.length; i += 4) {
      darkWheel ||= pixels[i] === 26 && pixels[i + 1] === 38 && pixels[i + 2] === 56;
      lightTableInk ||= i >= 665 * canvas.width * 4 && pixels[i] === 231 && pixels[i + 1] === 237 && pixels[i + 2] === 248;
      if (darkWheel && lightTableInk) break;
    }
    return { background: Array.from(pixels.slice(0, 4)), darkWheel, lightTableInk };
  }, png.toString('base64'));
  const chartMode = page.locator('#chart-mode');
  const degreeWheel = page.locator('#chart');
  const bodyCount = await degreeWheel.locator('[data-body]').count();
  await chartMode.selectOption('degrees');
  assert.equal(await degreeWheel.locator('[data-body-longitude]').count(), bodyCount);
  assert.equal(await degreeWheel.locator('[data-cusp-longitude]').count(), 12);
  assert(await degreeWheel.locator('[data-body-leader]').count() > 0);
  const radii = await degreeWheel.locator('[data-body]').evaluateAll(nodes =>
    nodes.map(node => Math.hypot(Number(node.dataset.x) - 280, Number(node.dataset.y) - 280)));
  assert(Math.max(...radii) - Math.min(...radii) < .0001);
  await page.locator('#save-image').click();
  assert.equal(await page.locator('#export-preview [data-cusp-longitude]').count(), 12);
  const previewLongitudes = page.locator('#export-preview [data-body-longitude]');
  const previewCount = await previewLongitudes.count();
  const checked = page.locator('#export-bodies input:checked');
  const initialCount = await checked.count();
  assert(initialCount >= 10 && initialCount <= 13);
  assert.match(await page.locator('#export-summary').textContent(), new RegExp(`表示 ${initialCount}／13天体`));
  const excluded = await checked.last().inputValue();
  await checked.last().uncheck();
  assert.match(await page.locator('#export-summary').textContent(), new RegExp(`表示 ${initialCount - 1}／13天体`));
  assert.equal(await page.locator(`#export-preview [data-body="${excluded}"]`).count(), 0);
  assert.equal(await previewLongitudes.count(), previewCount - 1);
  assert.equal(await page.locator(`#chart [data-body="${excluded}"]`).count(), 1);
  const { download, png } = await savePng('x');
  assert.deepEqual((await pngTheme(png)).background, [255, 255, 255, 255]);
  assert(png.length <= 5_000_000);
  assert.equal(png.readUInt32BE(16) * 4, png.readUInt32BE(20) * 3);
  if (process.env.TAMASCOPE_PNG) await download.saveAs(process.env.TAMASCOPE_PNG);
  await chartMode.selectOption('standard');
  assert.equal(await degreeWheel.locator('[data-body-longitude], [data-cusp-longitude]').count(), 0);
  await page.locator('#save-image').click();
  await page.locator('#export-bodies input[value="Eros"]').uncheck();
  await page.locator('#export-format').selectOption('full');
  assert.equal(await page.locator('#export-choices').isVisible(), false);
  assert.match(await page.locator('#export-summary').textContent(), /表示 13／13天体/);
  assert.equal(await page.locator('#export-preview [data-body="Eros"]').count(), 1);
  const full = await savePng('full');
  assert.equal(full.png.readUInt32BE(16), 1200);
  assert.notEqual(full.png.readUInt32BE(20), 1600);
  if (process.env.TAMASCOPE_FULL_PNG) await full.download.saveAs(process.env.TAMASCOPE_FULL_PNG);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: ({ files }) => files[0]?.type === 'image/png' });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ files: [file] }) => {
      const activated = navigator.userActivation.isActive;
      const header = [...new Uint8Array(await file.slice(0, 8).arrayBuffer())];
      window.sharedPng = { activated, header, name: file.name };
    } });
  });
  await page.locator('#save-image').click();
  await page.getByRole('button', { name: '共有用の画像を作成' }).click();
  await page.getByRole('button', { name: '画像を共有', exact: true }).tap();
  await page.waitForFunction(() => Boolean(window.sharedPng));
  assert.deepEqual(await page.evaluate(() => window.sharedPng), {
    activated: true, header: [137, 80, 78, 71, 13, 10, 26, 10], name: 'tamascope-x.png',
  });
  await page.locator('#export-close').click();
  assert(offlineResponses.some(response => response.url().endsWith(".wasm") && response.fromServiceWorker()));
  assert(offlineResponses.some(response => response.url().includes("se00433s-") && response.fromServiceWorker()));
  assert.deepEqual(errors, []);
  if (process.env.TAMASCOPE_SCREENSHOT) {
    await page.locator('#chart [data-body="Sun"]').tap();
    await page.screenshot({ path: process.env.TAMASCOPE_SCREENSHOT, fullPage: true });
  }
  if (process.env.TAMASCOPE_VERIFY_CATALOG) {
    await context.setOffline(false);
    await page.locator('#body-settings').click();
    await settings.waitFor();
    const inputs = settings.locator('#body-setting-list .body-choice input');
    const catalogCount = await inputs.evaluateAll(fields => new Set(fields.map(field => field.value)).size);
    assert.equal(catalogCount, 92);
    await inputs.evaluateAll(fields => {
      for (const field of fields) {
        if (!field.checked) field.click();
      }
    });
    await settings.getByRole('button', { name: '閉じる' }).click();
    await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
    const everything = await readCalculation();
    const count = Object.keys(everything.positions).length + everything.axisIds.length;
    assert.equal(count, catalogCount, await page.locator('#error').textContent());
    console.log(`PASS all ${count} catalog entries at the reference date`);
  }
  await page.locator('#preferences-button').click();
  const preferences = page.locator('#preferences-dialog');
  const settingsSection = preferences.locator('#preferences-section');
  await preferences.getByLabel('テーマ', { exact: true }).selectOption('dark');
  await preferences.getByLabel('支配星の方式', { exact: true }).selectOption('traditional');
  const appearanceBody = preferences.getByRole('combobox', { name: 'シンボルを調整する天体' });
  await appearanceBody.fill('４３３');
  await preferences.getByRole('option', { name: /エロス/ }).tap();
  assert.equal(await appearanceBody.inputValue(), 'エロス');
  await appearanceBody.fill('Moon');
  await appearanceBody.press('ArrowDown');
  await appearanceBody.press('Enter');
  assert.equal(await appearanceBody.inputValue(), '月');
  await preferences.locator('input[type="range"]').evaluate(input => {
    input.value = 110;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await preferences.getByLabel('天体シンボルのデフォルト色', { exact: true }).evaluate(input => {
    input.value = '#225577';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await preferences.getByLabel('色', { exact: true }).inputValue(), '#225577');
  await appearanceBody.fill('太陽');
  await appearanceBody.press('Enter');
  await preferences.getByLabel('色', { exact: true }).evaluate(input => {
    input.value = '#aa3355';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await preferences.locator('input[type="range"]').evaluate(input => {
    input.value = 125;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settingsSection.selectOption('orbs');
  const conjunction = preferences.locator('.orb-setting').first();
  await conjunction.getByLabel('主要天体 タイト').fill('7');
  await preferences.locator('#preferences-apply').click();
  assert.equal(await preferences.isVisible(), true);
  assert.match(await preferences.locator('#preferences-error').textContent(), /タイトがルーズ以下/);
  await conjunction.getByLabel('主要天体 タイト').fill('1.75');
  await settingsSection.selectOption('patterns');
  await preferences.getByLabel('一覧を表示', { exact: true }).uncheck();
  await preferences.locator('#preferences-apply').click();
  await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
  assert.equal(await page.locator('#patterns-section').isVisible(), false);
  const aspectOptions = await page.evaluate(() => JSON.parse(localStorage.getItem('tamascope-preferences')));
  assert.deepEqual(aspectOptions.orbs['0'], [1.75, 5, 1, 3]);
  assert.equal(await page.locator('#chart [data-body="Sun"] > svg').getAttribute('color'), '#aa3355');
  assert.equal(aspectOptions.symbolColor, '#225577');
  assert.equal(aspectOptions.theme, 'dark');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  assert.equal(await page.locator('#chart > circle').first().getAttribute('fill'), '#1a2638');
  assert.equal(await page.locator('.chart-display').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(26, 38, 56)');
  assert.equal(await page.locator('#aspect-table .hard').first().evaluate(node => getComputedStyle(node).color), 'rgb(255, 159, 177)');
  await page.locator('#body-settings').click();
  await pick('ドラゴンヘッド', 'MeanNode');
  await pick('ドラゴンヘッド', 'TrueNode');
  await pick('フォーチュン', 'PartOfFortuneDayNight');
  await settings.getByRole('button', { name: '閉じる' }).click();
  await page.locator('#positions').getByText('パート・オブ・フォーチュン（昼夜切替）', { exact: true }).waitFor();
  await page.locator('#save-image').click();
  assert.equal(await page.locator('#export-preview > circle').first().getAttribute('fill'), '#1a2638');
  const pickedForX = await page.locator('#export-bodies input:checked').evaluateAll(inputs => inputs.map(input => input.value));
  for (const name of pickedForX.slice(9)) await page.locator(`#export-bodies input[value="${name}"]`).uncheck();
  await page.locator('#export-bodies input[value="PartOfFortuneDayNight"]').check();
  const darkPng = { background: [18, 25, 38, 255], darkWheel: true, lightTableInk: true };
  const compactDark = await savePng('x');
  assert.deepEqual(await pngTheme(compactDark.png), darkPng);
  assert(compactDark.matrixLabels.join('').includes('パート・オブ・フォーチュン（昼夜切替）'));
  assert(!compactDark.matrixLabels.includes('パート・オブ・フォーチュン（昼夜切替）'));
  await page.locator('#save-image').click();
  await page.locator('#export-format').selectOption('full');
  const fullDark = await savePng('full');
  assert.deepEqual(await pngTheme(fullDark.png), darkPng);
  assert(fullDark.matrixLabels.join('').includes('パート・オブ・フォーチュン（昼夜切替）'));
  assert.deepEqual(aspectOptions.appearance.Moon, { size: 110 });
  assert.equal(await page.locator('#chart [data-body="Moon"] > svg').getAttribute('color'), '#225577');
  assert.equal(await page.locator('#positions tbody tr').nth(1).locator('svg').getAttribute('color'), '#225577');
  assert.equal(await page.locator('#chart [data-ruler-for="scorpio"]').getAttribute('data-ruler'), 'Mars');
  await page.locator('#symbol-zoom').evaluate(input => {
    input.value = 120;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await page.locator('#symbol-zoom-value').textContent(), '120%');
  await page.locator('#expand-chart').click();
  assert.equal(await page.locator('#wheel-wrap').evaluate(node => node.scrollWidth > node.clientWidth), true);
  await page.locator('#expand-chart').click();
  await page.locator('#preferences-button').click();
  await settingsSection.selectOption('data');
  assert.match(await preferences.locator('#preferences-panel').textContent(), /保存済みの小惑星データ/);
  page.once('dialog', dialog => dialog.accept());
  await preferences.getByRole('button', { name: 'エロスの天体暦を削除' }).click();
  await preferences.getByRole('button', { name: 'エロスの天体暦を削除' }).waitFor({ state: 'detached' });
  const remaining = await cachedAsteroid();
  assert(remaining >= 2);
  await preferences.getByRole('button', { name: '初期値に戻す' }).click();
  await preferences.locator('#preferences-apply').click();
  await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
  assert.equal(await cachedAsteroid(), remaining);
  assert.equal(await page.locator('#symbol-zoom-value').textContent(), '100%');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.equal(await page.locator('#chart > circle').first().getAttribute('fill'), '#ffffff');
  assert.equal(await page.locator('#chart [data-body="Eros"]').count(), 0);
  assert.equal(await page.locator('#chart [data-body="Sun"] > svg').getAttribute('color'), null);
  const initialBodies = await page.evaluate(() => localStorage.getItem('tamascope-body-selection'));
  await page.locator('#body-settings').click();
  await pick('太陽', 'Sun', false);
  await pick('DSC', 'DSC');
  await settings.getByRole('button', { name: '閉じる' }).click();
  await page.locator('#chart [data-body="DSC"]').waitFor();
  await page.locator('#body-settings').click();
  await search.fill('太陽');
  assert.equal(await settings.locator('input[value="Sun"]').isChecked(), false);
  await settings.getByRole('button', { name: '初期値に戻す' }).click();
  assert.equal(await settings.locator('input[value="Sun"]').isChecked(), true);
  await search.fill('DSC');
  assert.equal(await settings.locator('input[value="DSC"]').isChecked(), false);
  await settings.getByRole('button', { name: '閉じる' }).click();
  await page.locator('#chart [data-body="Sun"]').waitFor();
  assert.equal(await page.locator('#chart [data-body="DSC"]').count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('tamascope-body-selection')), initialBodies);
  assert.equal(await cachedAsteroid(), remaining);
  await page.locator('#preferences-button').click();
  await preferences.getByLabel('テーマ', { exact: true }).selectOption('dark');
  await preferences.locator('#preferences-apply').click();
  await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
  await page.reload();
  await page.waitForFunction(() => !document.querySelector('#calculate').disabled);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.locator('#preferences-button').click();
  assert.equal(await preferences.getByLabel('テーマ', { exact: true }).inputValue(), 'dark');
  assert.equal(await preferences.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(26, 38, 56)');
  console.log(`PASS ${prefix} mobile chart, result tables, 12 SVG signs, six house systems, asteroid cache, offline PNG (${expanded.version})`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
