import './style.css';
import { createEphemeris, stationDirection } from './ephemeris.js';
import { bodyDetails, houseNames, normalize, planetNames, renderChart, symbol } from './chart.js';
import { renderResults, resultData, subsetResults } from './results.js';
import { makeShareImage, shareImagePlan } from './share-image.js';
import prefectures from './data/prefectures.json';
import { axes, bodiesById, majorIds } from './catalog.js';
import { asteroidCode, asteroidFile, asteroidFiles, createAsteroidStore, matchingAsteroidFiles } from './asteroid-data.js';
import { createBodySettings } from './body-settings.js';
import { createPreferences, defaultPreferences } from './preferences.js';
import { createMajorStore } from './major-data.js';

const form = document.querySelector('#inputs');
const status = document.querySelector('#status');
const offlineStatus = document.querySelector('#offline-status');
const busyOverlay = document.querySelector('#busy-overlay');
const busyLabel = document.querySelector('#busy-label');
const main = document.querySelector('main');
const sourceLink = document.querySelector('#source-link');
if (import.meta.env.VITE_SOURCE_URL) {
  sourceLink.href = import.meta.env.VITE_SOURCE_URL;
  sourceLink.hidden = false;
}
const errorBox = document.querySelector('#error');
const result = document.querySelector('#result');
const chart = document.querySelector('#chart');
const chartContext = document.querySelector('#chart-context');
const chartOverflow = document.querySelector('#chart-overflow');
const chartControls = document.querySelector('#chart-controls');
const chartMode = document.querySelector('#chart-mode');
const symbolZoom = document.querySelector('#symbol-zoom');
const zoomValue = document.querySelector('#symbol-zoom-value');
const expandChart = document.querySelector('#expand-chart');
const wheelWrap = document.querySelector('#wheel-wrap');
const selection = document.querySelector('#selection');
const calculate = document.querySelector('#calculate');
const house = document.querySelector('#house');
const prefecture = document.querySelector('#prefecture');
const tapData = document.querySelector('#tap-data');
const highlight = document.querySelector('#highlight');
const filters = [...document.querySelectorAll('.inline input')];
const saveImage = document.querySelector('#save-image');
const exportMessage = document.querySelector('#export-message');
const exportDialog = document.querySelector('#export-dialog');
const exportFormat = document.querySelector('#export-format');
const exportBodies = document.querySelector('#export-bodies');
const exportChoices = document.querySelector('#export-choices');
const exportSummary = document.querySelector('#export-summary');
const exportPreview = document.querySelector('#export-preview');
const exportDownload = document.querySelector('#export-download');
const exportProgress = document.querySelector('#export-progress');
const exportClose = document.querySelector('#export-close');
const stored = key => localStorage.getItem(`tamascope-${key}`);
const save = (key, value) => localStorage.setItem(`tamascope-${key}`, value);
const pad = number => String(number).padStart(2, '0');
const offsetLabel = offset => `UTC${offset < 0 ? '−' : '+'}${pad(Math.abs(offset))}:00`;
let model;
let selected;
let selectionSource;
let selectedPattern;
let data;
let imageData;
let expandedChart = false;
let preferences = defaultPreferences();
const persistedPreferences = stored('preferences');
if (persistedPreferences) preferences = { ...preferences, ...JSON.parse(persistedPreferences) };
else {
  preferences.showPatterns = stored('show-patterns') !== 'false';
  preferences.patternTypes = preferences.patternTypes.filter(name => stored(`pattern-${name}`) !== 'false');
}
function applyTheme() {
  document.documentElement.dataset.theme = preferences.theme;
  document.querySelector('meta[name="theme-color"]').content = preferences.theme === 'dark' ? '#0d131f' : '#111b2a';
}
applyTheme();
const savedBodies = stored('body-selection');
const defaultBodies = () => new Set([...bodiesById.values()].filter(body => body.enabled).map(body => body.id));
let enabledBodies = savedBodies ? new Set(JSON.parse(savedBodies)) : defaultBodies();
if (!savedBodies && stored('eros') === 'true') enabledBodies.add('Eros');

for (let offset = -12; offset <= 14; offset++) {
  document.querySelector('#offset').add(new Option(offsetLabel(offset), offset, offset === 9, offset === 9));
}
for (const [key, name] of Object.entries(houseNames)) house.add(new Option(name, key));
const prefectureByName = new Map(prefectures.map(item => [item.name, item]));
for (const name of prefectureByName.keys()) prefecture.add(new Option(name, name));
prefecture.value = '';
prefecture.addEventListener('change', () => {
  const preset = prefectureByName.get(prefecture.value);
  if (!preset) return;
  for (const coordinate of ['latitude', 'longitude']) {
    const minutes = Math.round(preset[coordinate] * 60);
    const degreesField = form.elements[`${coordinate}Degrees`];
    const minutesField = form.elements[`${coordinate}Minutes`];
    degreesField.value = Math.floor(minutes / 60);
    minutesField.value = minutes % 60;
    degreesField.removeAttribute('aria-invalid');
    minutesField.removeAttribute('aria-invalid');
  }
});
for (const coordinate of ['latitude', 'longitude']) {
  for (const part of ['Degrees', 'Minutes']) {
    form.elements[`${coordinate}${part}`].addEventListener('input', () => { prefecture.value = ''; });
  }
}
house.value = Object.hasOwn(houseNames, stored('house')) ? stored('house') : 'P';
tapData.value = ['none', 'name', 'detail'].includes(stored('tap-data')) ? stored('tap-data') : 'name';
highlight.checked = stored('highlight') !== 'false';
for (const filter of filters) filter.checked = stored(filter.name) !== 'false';
symbolZoom.value = stored('symbol-zoom') ?? 100;
chartMode.value = stored('chart-mode') === 'degrees' ? 'degrees' : 'standard';
const patternOptions = () => ({ show: preferences.showPatterns, types: new Set(preferences.patternTypes) });

function renderTables() {
  if (data) renderResults(data, patternOptions(), selectedPattern, pattern => {
    selected = undefined;
    selectionSource = undefined;
    selectedPattern = selectedPattern?.id === pattern.id ? undefined : pattern;
    rerender();
    renderTables();
  });
}

function chartOptions(pattern = selectedPattern, expanded = expandedChart) {
  const options = Object.fromEntries(filters.map(filter => [filter.name, filter.checked]));
  return { ...options, ...preferences, highlight: highlight.checked, rulerSelection: selectionSource === 'ruler',
    pattern, expanded, mode: chartMode.value, zoom: Number(symbolZoom.value) };
}

function rerender() {
  const omitted = renderChart(chart, model, chartOptions(), selected, (name, source = 'body') => {
    if (selectedPattern) {
      selectedPattern = undefined;
      renderTables();
    }
    selected = selected === name && selectionSource === source ? undefined : name;
    selectionSource = selected ? source : undefined;
    rerender();
  });
  wheelWrap.classList.toggle('expanded', expandedChart);
  const chartWidth = Number(chart.getAttribute('viewBox').split(' ')[2]);
  chart.style.setProperty('--expanded-wheel-width', `${chartWidth}px`);
  zoomValue.textContent = `${symbolZoom.value}%`;
  chartOverflow.hidden = omitted.length === 0;
  chartOverflow.textContent = omitted.length ? `チャートに収まらない天体：${omitted.map(name => planetNames[name]).join('、')}` : '';
  selection.replaceChildren();
  selection.hidden = !selected || tapData.value === 'none';
  if (!selection.hidden) {
    const heading = document.createElement('strong');
    heading.append(symbol(selected, 0, 0, 18, preferences.appearance[selected]?.color ?? preferences.symbolColor), planetNames[selected]);
    selection.append(heading);
    if (tapData.value === 'detail') {
      const { location, sabian } = bodyDetails(model, selected);
      for (const text of [location, sabian]) {
        const paragraph = document.createElement('p');
        paragraph.textContent = text;
        selection.append(paragraph);
      }
    }
  }
}
function setModel(next) {
  model = next;
  selected = undefined;
  selectionSource = undefined;
  selectedPattern = undefined;
  data = resultData(next, preferences);
  const { date, offset, latitudeText, longitudeText } = next.input;
  const time = offset === 9 ? date : `${date} ${offsetLabel(offset)}`;
  chartContext.textContent = `${time} · 緯度 ${latitudeText} / 経度 ${longitudeText} · ${houseNames[next.system]}`;
  chartContext.hidden = false;
  chartControls.hidden = false;
  result.textContent = JSON.stringify(next, null, 2);
  document.querySelector('#result-tables').hidden = false;
  saveImage.hidden = false;
  exportMessage.hidden = true;
  renderTables();
  rerender();
}

chart.addEventListener('click', () => {
  selected = undefined;
  selectionSource = undefined;
  if (selectedPattern) {
    selectedPattern = undefined;
    renderTables();
  }
  rerender();
});
for (const filter of filters) filter.addEventListener('change', () => { save(filter.name, filter.checked); rerender(); });
tapData.addEventListener('change', () => { save('tap-data', tapData.value); rerender(); });
highlight.addEventListener('change', () => { save('highlight', highlight.checked); rerender(); });
chartMode.addEventListener('change', () => { save('chart-mode', chartMode.value); rerender(); });
symbolZoom.addEventListener('input', () => rerender());
symbolZoom.addEventListener('change', () => save('symbol-zoom', symbolZoom.value));

const portraitTablet = matchMedia('(min-width: 761px) and (max-width: 1024px) and (orientation: portrait)');
let pinch;
function setPinchWidth(width) {
  const zoomed = width > wheelWrap.clientWidth + 1;
  wheelWrap.classList.toggle('pinch-zoomed', zoomed);
  if (zoomed) wheelWrap.style.setProperty('--pinch-width', `${width}px`);
  else wheelWrap.style.removeProperty('--pinch-width');
  expandChart.setAttribute('aria-pressed', String(zoomed));
  expandChart.textContent = zoomed ? '通常表示に戻す' : 'チャートを拡大';
}

function pinchGeometry([a, b]) {
  return {
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
  };
}

wheelWrap.addEventListener('touchstart', event => {
  if (!model || !portraitTablet.matches || expandedChart || event.touches.length !== 2) return;
  const start = pinchGeometry(event.touches);
  const bounds = chart.getBoundingClientRect();
  pinch = { distance: Math.max(1, start.distance), width: bounds.width,
    x: (start.x - bounds.left) / bounds.width, y: (start.y - bounds.top) / bounds.height };
}, { passive: true });
wheelWrap.addEventListener('touchmove', event => {
  if (!pinch || event.touches.length !== 2) return;
  if (event.cancelable) event.preventDefault();
  const current = pinchGeometry(event.touches);
  const base = wheelWrap.clientWidth;
  const width = Math.max(base, Math.min(base * 3, pinch.width * current.distance / pinch.distance));
  setPinchWidth(width);
  const bounds = chart.getBoundingClientRect();
  wheelWrap.scrollLeft += bounds.left + pinch.x * bounds.width - current.x;
  wheelWrap.scrollTop += bounds.top + pinch.y * bounds.height - current.y;
}, { passive: false });
for (const type of ['touchend', 'touchcancel']) wheelWrap.addEventListener(type, () => { pinch = undefined; });
portraitTablet.addEventListener('change', () => {
  pinch = undefined;
  if (wheelWrap.classList.contains('pinch-zoomed')) setPinchWidth(0);
});

expandChart.addEventListener('click', () => {
  if (wheelWrap.classList.contains('pinch-zoomed')) {
    setPinchWidth(0);
    return;
  }
  expandedChart = !expandedChart;
  expandChart.setAttribute('aria-pressed', String(expandedChart));
  expandChart.textContent = expandedChart ? '通常表示に戻す' : 'チャートを拡大';
  rerender();
  if (expandedChart) wheelWrap.scrollLeft = (wheelWrap.scrollWidth - wheelWrap.clientWidth) / 2;
});
rerender();

function defaultImageNames() {
  if (shareImagePlan(data, patternOptions()).fits) return new Set(data.rows.map(row => row.name));
  const names = new Set();
  for (const { name } of data.rows) {
    names.add(name);
    if (!shareImagePlan(subsetResults(data, names), patternOptions()).fits) names.delete(name);
  }
  return names;
}

const exportShare = document.querySelector('#export-share');
let preparedPng;

function canSharePng(file) {
  return typeof navigator.share === 'function' &&
    navigator.canShare?.({ files: [file] }) === true;
}

function updateExportPreview() {
  preparedPng = undefined;
  exportShare.textContent = '共有用の画像を作成';
  exportShare.hidden = !canSharePng(new File([], 'chart.png', { type: 'image/png' }));
  const full = exportFormat.value === 'full';
  exportChoices.hidden = full;
  exportProgress.hidden = true;
  const names = new Set([...exportBodies.querySelectorAll('input:checked')].map(input => input.value));
  imageData = full ? data : subsetResults(data, names);
  const plan = shareImagePlan(imageData, patternOptions(), exportFormat.value);
  const count = `表示 ${imageData.rows.length}／${data.rows.length}天体`;
  exportSummary.textContent = plan.fits
    ? (full ? `${count} · 1200 × ${plan.bottom} px` : `${count} · 1200 × 1600 px・5 MB以内`)
    : `${count} · ${imageData.rows.length === 0 ? '天体を1つ以上選んでください。' :
      full ? '1枚に保存できる画像サイズを超えています。' : '画像に収まるよう、天体を減らしてください。'}`;
  exportDownload.disabled = !plan.fits;
  exportShare.disabled = !plan.fits;
  const positions = full ? model.positions : Object.fromEntries(
    Object.entries(model.positions).filter(([name]) => names.has(name)));
  const pattern = imageData.patterns.find(item => item.id === selectedPattern?.id) ?? null;
  const selectedInImage = Object.hasOwn(positions, selected) || model.axisIds.includes(selected);
  const previewModel = { ...model, positions };
  const previewSelection = selectedInImage ? selected : undefined;
  const omitted = renderChart(exportPreview, previewModel, chartOptions(pattern, false), previewSelection, () => {});
  if (omitted.length) {
    renderChart(exportPreview, previewModel, chartOptions(pattern, true), previewSelection, () => {});
  }
}

saveImage.addEventListener('click', () => {
  if (!data) return;
  exportFormat.value = 'x';
  exportBodies.replaceChildren();
  const names = defaultImageNames();
  for (const { name } of data.rows) {
    const field = document.createElement('label');
    field.className = 'toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = name;
    input.checked = names.has(name);
    field.append(input, planetNames[name]);
    exportBodies.append(field);
  }
  exportMessage.hidden = true;
  updateExportPreview();
  exportDialog.showModal();
});
exportFormat.addEventListener('change', updateExportPreview);
exportBodies.addEventListener('change', updateExportPreview);
exportDialog.addEventListener('cancel', event => {
  if (exportClose.disabled) event.preventDefault();
});

async function preparePng() {
  const format = exportFormat.value;
  exportDownload.disabled = true;
  exportShare.disabled = true;
  exportFormat.disabled = true;
  exportChoices.disabled = true;
  exportClose.disabled = true;
  exportProgress.textContent = 'PNGを作成しています';
  exportProgress.hidden = false;
  try {
    const blob = await makeShareImage(exportPreview, imageData, patternOptions(), {
      format, total: data.rows.length, theme: preferences.theme,
    });
    preparedPng = new File([blob], `tamascope-${format}.png`, { type: 'image/png' });
    return preparedPng;
  } catch (error) {
    exportProgress.textContent = error.message;
  } finally {
    exportDownload.disabled = false;
    exportShare.disabled = false;
    exportFormat.disabled = false;
    exportChoices.disabled = false;
    exportClose.disabled = false;
  }
}

exportDownload.addEventListener('click', async () => {
  const file = preparedPng ?? await preparePng();
  if (!file) return;
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  exportMessage.textContent = 'PNGを作成しました';
  exportMessage.hidden = false;
  exportDialog.close();
});

exportShare.addEventListener('click', async () => {
  if (!preparedPng) {
    const file = await preparePng();
    if (!file) return;
    if (!canSharePng(file)) {
      exportProgress.textContent = 'この画像は共有できません。ダウンロードをお使いください。';
      exportShare.disabled = true;
      return;
    }
    exportShare.textContent = '画像を共有';
    exportProgress.textContent = 'iPhoneでは「画像を共有」から「画像を保存」を選ぶと、写真アプリに保存できます。';
    return;
  }
  try {
    await navigator.share({ files: [preparedPng] });
  } catch (error) {
    if (error.name === 'AbortError' || !exportDialog.open) return;
    exportProgress.hidden = false;
    exportProgress.textContent = '共有を開けませんでした。もう一度試すか、ダウンロードをお使いください。';
  }
});

const dateFields = ['year', 'month', 'day', 'hour', 'minute'];
for (const [index, name] of dateFields.slice(0, -1).entries()) {
  const input = form.elements[name];
  const advance = event => {
    const { value, maxLength, selectionStart } = input;
    if (!event.isComposing && value.length === maxLength && selectionStart === value.length && /^\d+$/.test(value)) {
      form.elements[dateFields[index + 1]].focus();
    }
  };
  input.addEventListener('input', advance);
  input.addEventListener('compositionend', advance);
}

function readInput() {
  function invalid(name, message) {
    const field = form.elements[name];
    field.setAttribute('aria-invalid', 'true');
    field.focus();
    throw new Error(message);
  }
  function integer(name, min, max, label) {
    const raw = form.elements[name].value.trim().replace(/^−/, '-');
    const value = Number(raw);
    if (!/^-?\d+$/.test(raw) || value < min || value > max) {
      invalid(name, `${label}は${min}〜${max}の整数で入力してください。`);
    }
    return value;
  }
  function coordinate(key, limit, name) {
    const degree = integer(`${key}Degrees`, -limit, limit, `${name}の度`);
    const minute = integer(`${key}Minutes`, 0, 59, `${name}の分`);
    if (Math.abs(degree) === limit && minute !== 0) invalid(`${key}Minutes`, `${name}の上限では分を0にしてください。`);
    const negative = degree < 0 || Object.is(degree, -0);
    return {
      value: (negative ? -1 : 1) * (Math.abs(degree) + minute / 60),
      text: `${negative ? '−' : ''}${pad(Math.abs(degree))}°${pad(minute)}'`,
    };
  }
  const year = integer('year', 1, 9999, '年');
  const month = integer('month', 1, 12, '月');
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const day = integer('day', 1, [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1], '日');
  const hour = integer('hour', 0, 23, '時');
  const minute = integer('minute', 0, 59, '時刻の分');
  const offset = Number(form.elements.offset.value);
  const latitude = coordinate('latitude', 90, '緯度');
  const longitude = coordinate('longitude', 180, '経度');
  return {
    year, month, day, hour, minute, offset,
    latitude: latitude.value, longitude: longitude.value,
    latitudeText: latitude.text, longitudeText: longitude.text,
    date: `${year}/${pad(month)}/${pad(day)} ${pad(hour)}:${pad(minute)}`,
  };
}

function reportError(error) {
  errorBox.textContent = error.message;
  errorBox.hidden = false;
  status.textContent = '入力・計算エラー';
}
function setBusy(message) {
  busyOverlay.hidden = !message;
  main.inert = Boolean(message);
  if (!message) return;
  busyLabel.textContent = message;
  status.textContent = '';
}

async function readFile(url, label = '天体暦') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`${label}を取得できません（HTTP ${response.status}）。`);
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`${label}の取得がタイムアウトしました。通信状態を確認してください。`);
    if (error instanceof TypeError) throw new Error(`${label}を読み込めませんでした。通信状態を確認してください。`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function prepareOfflineCache() {
  const worker = navigator.serviceWorker;
  if (!import.meta.env.PROD || !worker || worker.controller) return;
  offlineStatus.hidden = false;
  offlineStatus.textContent = 'オフライン用データを保存中';
  let resolveControl;
  const controlled = new Promise(resolve => { resolveControl = resolve; });
  const checkControl = () => { if (worker.controller) resolveControl(true); };
  worker.addEventListener('controllerchange', checkControl);
  let timer;
  try {
    const ready = await Promise.race([
      worker.register(new URL('./sw.js', document.baseURI))
        .then(() => { checkControl(); return controlled; }),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), 20000); }),
    ]);
    offlineStatus.hidden = ready;
    if (!ready) offlineStatus.textContent = 'オフライン用データの保存に時間がかかっています。オンラインでは描画できます。';
  } catch {
    offlineStatus.textContent = 'オフライン用データを準備できませんでした。オンラインでは描画できます。';
  } finally {
    clearTimeout(timer);
    worker.removeEventListener('controllerchange', checkControl);
  }
}

async function start() {
  setBusy('天体暦を読み込み中');
  void prepareOfflineCache();
  const majorStore = createMajorStore(readFile);
  const files = await majorStore.initial();
  setBusy('計算エンジンを起動中');
  const swe = await createEphemeris(files, readFile);
  const asteroidStore = createAsteroidStore(readFile);
  const settings = createBodySettings({
    store: asteroidStore,
    getDay: () => model?.jd,
    selected: () => enabledBodies,
    defaults: defaultBodies,
    colorFor: id => preferences.appearance[id]?.color ?? preferences.symbolColor,
    onApply: async next => {
      enabledBodies = next;
      save('body-selection', JSON.stringify([...enabledBodies]));
      if (model) await update(model.input, model.system, false);
    },
  });
  let resetPending = false;
  const preferencePanel = createPreferences({
    get: () => preferences,
    write: next => {
      preferences = next;
      applyTheme();
      save('preferences', JSON.stringify(next));
      const system = resetPending ? 'P' : model?.system;
      resetPending = false;
      if (model) void update(model.input, system, false);
      else rerender();
    },
    reset: () => {
      resetPending = true;
      enabledBodies = defaultBodies();
      save('body-selection', JSON.stringify([...enabledBodies]));
      house.value = 'P';
      save('house', 'P');
      tapData.value = 'name';
      save('tap-data', 'name');
      highlight.checked = true;
      save('highlight', true);
      symbolZoom.value = '100';
      save('symbol-zoom', 100);
      if (expandedChart) expandChart.click();
      for (const filter of filters) {
        filter.checked = true;
        save(filter.name, true);
      }
    },
    store: asteroidStore,
    remove: async (id, files) => {
      await asteroidStore.remove(swe, files);
      enabledBodies.delete(id);
      for (const body of bodiesById.values()) {
        if (!body.number) continue;
        const candidates = asteroidFiles(body.number);
        if (candidates.some(file => files.includes(file)) && !candidates.some(file => asteroidStore.has(file))) {
          enabledBodies.delete(body.id);
        }
      }
      save('body-selection', JSON.stringify([...enabledBodies]));
    },
  });

  function calculateHouse(jd, input, sun, system) {
    const solar = system === 'solar' || system === 'solarSign';
    const houses = swe.houses(jd, input.latitude, input.longitude, solar ? 'E' : system);
    if (solar) {
      const start = system === 'solar' ? sun : Math.floor(sun / 30) * 30;
      houses.cusps = Array.from({ length: 12 }, (_, index) => normalize(start + 30 * index));
    }
    return houses;
  }

  function derived(body, jd, input, houses, sun, moon) {
    if (body.id === 'Vertex') return { longitude: houses.vertex };
    if (body.id === 'AntiVertex') return { longitude: normalize(houses.vertex + 180) };
    if (body.family === 'fortune') {
      const day = body.id === 'PartOfFortuneDay' || swe.isDay(jd, input.latitude, input.longitude);
      return { longitude: normalize(houses.ascendant + (day ? moon - sun : sun - moon)) };
    }
    const value = swe.position(jd, body.code);
    return body.opposite ? { ...value, longitude: normalize(value.longitude + 180) } : value;
  }

  async function update(input, system, allowDownload) {
    calculate.disabled = true;
    house.disabled = true;
    settings.setBusy(true);
    preferencePanel.setBusy(true);
    errorBox.hidden = true;
    setBusy('計算中');
    try {
      const { year, month, day, hour, minute, offset } = input;
      const jd = swe.julianDay(year, month, day, hour + minute / 60 - offset);
      await majorStore.ensure(jd, swe);
      const utcYear = jd < swe.julianDay(year, 1, 1, 0) ? year - 1 :
        jd >= swe.julianDay(year + 1, 1, 1, 0) ? year + 1 : year;
      const sun = swe.position(jd, 0);
      const moon = swe.position(jd, 1);
      const houses = calculateHouse(jd, input, sun.longitude, system);
      const positions = {};
      const retrogrades = {};
      const longitudeSpeeds = {};
      const stations = {};
      const errors = [];
      const candidates = [...bodiesById.values()].filter(body => enabledBodies.has(body.id));
      const axisIds = axes.filter(axis => enabledBodies.has(axis.id)).map(axis => axis.id);
      await asteroidStore.refresh();
      asteroidStore.beginDraw();
      const missingFiles = new Set(candidates.filter(body => body.number)
        .map(body => asteroidFile(body.number, jd, asteroidStore.has)).filter(file => file && !asteroidStore.has(file)));
      const downloads = allowDownload && navigator.onLine ? missingFiles.size : 0;
      let completed = 0;
      for (const body of candidates) {
        if (axisIds.includes(body.id)) continue;
        try {
          let value;
          if (majorIds.has(body.id)) {
            value = body.id === 'Sun' ? sun : body.id === 'Moon' ? moon : swe.position(jd, body.code);
          } else if (body.number) {
            const file = asteroidFile(body.number, jd, asteroidStore.has);
            if (!file) throw new Error('暦ファイルの対応期間外です。');
            if (!asteroidStore.has(file) && (!allowDownload || !navigator.onLine)) {
              throw new Error(navigator.onLine ? '未取得です。「描画」を押すと取得します。' : 'オフラインで暦ファイルが未取得です。');
            }
            const downloading = downloads > 0 && missingFiles.delete(file);
            if (downloading) setBusy(`小惑星データを取得中（${++completed}/${downloads}件）`);
            await asteroidStore.mount(swe, file);
            const code = asteroidCode(body.number);
            try {
              value = swe.position(jd, code);
            } catch (error) {
              // Adjacent common ephemeris files overlap and the engine chooses one by its epoch.
              const adjacent = matchingAsteroidFiles(body.number, jd).find(name => name !== file &&
                (asteroidStore.has(name) || (allowDownload && navigator.onLine)));
              if (!file.startsWith('seas_') || !adjacent) throw error;
              await asteroidStore.mount(swe, adjacent);
              value = swe.position(jd, code);
            }
          } else {
            value = derived(body, jd, input, houses, sun.longitude, moon.longitude);
          }
          positions[body.id] = value.longitude;
          retrogrades[body.id] = value.retrograde ?? false;
          if (majorIds.has(body.id)) {
            longitudeSpeeds[body.id] = value.longitudeSpeed;
            const direction = stationDirection(swe, jd, body, value.longitudeSpeed);
            if (direction !== undefined) stations[body.id] = direction;
          }
        } catch (error) {
          if (majorIds.has(body.id)) throw error;
          errors.push(`${body.name}：${error.message}`);
        }
      }
      setModel({ version: swe.version, input, jd, utcYear, positions, retrogrades, longitudeSpeeds, stations, axisIds, system, houses: { [system]: houses } });
      if (errors.length) {
        errorBox.textContent = errors.join(' ');
        errorBox.hidden = false;
      }
      status.textContent = '計算完了';
    } catch (error) {
      reportError(error);
    } finally {
      setBusy();
      calculate.disabled = false;
      house.disabled = false;
      settings.setBusy(false);
      preferencePanel.setBusy(false);
    }
  }

  house.addEventListener('change', () => {
    const system = house.value;
    save('house', system);
    if (model && !calculate.disabled) void update(model.input, system, false);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (calculate.disabled) return;
    for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
    try {
      void update(readInput(), house.value, true);
    } catch (error) {
      reportError(error);
    }
  });
  status.dataset.ready = 'true';
  calculate.disabled = false;
  setBusy();
}

start().catch(error => {
  status.textContent = '起動エラー';
  busyLabel.textContent = error.message;
  document.querySelector('#busy-spinner').hidden = true;
  document.querySelector('#busy-retry').hidden = false;
  document.querySelector('#busy-retry').focus();
});
