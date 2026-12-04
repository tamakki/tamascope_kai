import { asteroidFiles, asteroidPeriod, asteroidSize, formatBytes } from './asteroid-data.js';
import { bodiesById } from './catalog.js';
import { aspectDefinitions, formatAngle } from './chart.js';
import { patternNames } from './results.js';

export const defaultPreferences = () => ({ theme: 'light', ruler: 'modern', symbolColor: null, appearance: {}, orbs: {}, showPatterns: true, patternTypes: [...patternNames] });

function node(tag, text) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  return result;
}
function field(label, input) {
  const result = node('label', label);
  result.append(input);
  return result;
}

function symbolBodyPicker(initialId, onSelect) {
  const wrapper = node('div');
  const input = node('input');
  input.type = 'search';
  input.autocomplete = 'off';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'appearance-body-options');
  const list = node('ul');
  list.id = 'appearance-body-options';
  list.className = 'body-suggestions';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', '天体の候補');
  const searchKey = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase();
  let selected = initialId;
  let matches = [];
  let active = -1;
  const close = () => {
    input.value = bodiesById.get(selected).name;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    list.hidden = true;
  };
  const choose = entry => {
    selected = entry.id;
    close();
    onSelect(selected);
  };
  const show = (query = '') => {
    const key = searchKey(query.trim());
    matches = [...bodiesById.values()].filter(entry =>
      [entry.name, entry.original, entry.number, entry.id].some(value => searchKey(value).includes(key)));
    active = -1;
    input.removeAttribute('aria-activedescendant');
    list.replaceChildren(...matches.map((entry, index) => {
      const option = node('li', entry.name);
      option.id = `appearance-body-option-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      if (entry.number) option.append(node('small', `(${entry.number}) ${entry.original}`));
      option.addEventListener('mousedown', event => event.preventDefault());
      option.addEventListener('click', () => choose(entry));
      return option;
    }));
    if (!matches.length) {
      const empty = node('li', '該当する天体がありません。');
      empty.setAttribute('role', 'option');
      empty.setAttribute('aria-disabled', 'true');
      list.append(empty);
    }
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('focus', () => { input.select(); show(); });
  input.addEventListener('click', () => { if (list.hidden) { input.select(); show(); } });
  input.addEventListener('input', () => show(input.value));
  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !list.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (list.hidden) show();
      if (!matches.length) return;
      list.children[active]?.setAttribute('aria-selected', 'false');
      active = event.key === 'ArrowDown' ? Math.min(active + 1, matches.length - 1) :
        (active < 0 ? matches.length - 1 : Math.max(active - 1, 0));
      const option = list.children[active];
      option.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && !list.hidden && matches.length) {
      event.preventDefault();
      choose(matches[Math.max(0, active)]);
    }
  });
  close();
  wrapper.append(field('シンボルを調整する天体', input), list);
  return wrapper;
}

export function createPreferences({ get, write, reset, store, remove }) {
  const button = document.querySelector('#preferences-button');
  const dialog = document.querySelector('#preferences-dialog');
  const section = document.querySelector('#preferences-section');
  const panel = document.querySelector('#preferences-panel');
  const message = document.querySelector('#preferences-error');
  const apply = document.querySelector('#preferences-apply');
  const resetButton = document.querySelector('#preferences-reset');
  let draft;
  let resetAll;
  let readOrbs;
  let managingData = false;

  function appearance() {
    const theme = node('select');
    theme.setAttribute('aria-label', 'テーマ');
    theme.add(new Option('ライト', 'light'));
    theme.add(new Option('ダーク', 'dark'));
    theme.value = draft.theme;
    theme.addEventListener('change', () => { draft.theme = theme.value; });
    const ruler = node('select');
    ruler.setAttribute('aria-label', '支配星の方式');
    ruler.add(new Option('現代式', 'modern'));
    ruler.add(new Option('伝統式', 'traditional'));
    ruler.value = draft.ruler;
    ruler.addEventListener('change', () => { draft.ruler = ruler.value; });
    let bodyId = bodiesById.keys().next().value;
    const body = symbolBodyPicker(bodyId, id => { bodyId = id; sync(); });
    const defaultColor = node('input');
    defaultColor.type = 'color';
    const themeSymbolColor = () => draft.theme === 'dark' ? '#e2eaff' : '#213858';
    defaultColor.value = draft.symbolColor ?? themeSymbolColor();
    const color = node('input');
    color.type = 'color';
    const size = node('input');
    size.type = 'range';
    size.min = 60;
    size.max = 160;
    size.step = 5;
    const sizeValue = node('output');
    const sizeLabel = field('大きさ ', sizeValue);
    sizeLabel.append(size);
    const restore = node('button', 'この天体の外観を初期値に戻す');
    restore.type = 'button';
    function sync() {
      const style = draft.appearance[bodyId];
      color.value = style?.color ?? defaultColor.value;
      size.value = style?.size ?? 100;
      sizeValue.textContent = `${size.value}%`;
    }
    defaultColor.addEventListener('input', () => { draft.symbolColor = defaultColor.value; sync(); });
    theme.addEventListener('change', () => {
      defaultColor.value = draft.symbolColor ?? themeSymbolColor();
      sync();
    });
    color.addEventListener('input', () => {
      draft.appearance[bodyId] = { ...draft.appearance[bodyId], color: color.value };
    });
    size.addEventListener('input', () => {
      draft.appearance[bodyId] = { ...draft.appearance[bodyId], size: Number(size.value) };
      sizeValue.textContent = `${size.value}%`;
    });
    restore.addEventListener('click', () => { delete draft.appearance[bodyId]; sync(); });
    sync();
    panel.append(field('テーマ', theme), field('支配星の方式', ruler),
      field('天体シンボルのデフォルト色', defaultColor), body, field('色', color), sizeLabel, restore);
  }

  function orbs() {
    const captions = ['主要天体 タイト', '主要天体 ルーズ', 'その他 タイト', 'その他 ルーズ'];
    const editable = aspectDefinitions.map(aspect => {
      const group = node('fieldset');
      group.className = 'orb-setting';
      group.append(node('legend', `${aspect.name} ${formatAngle(aspect.angle)}°`));
      const limits = draft.orbs[aspect.id] ?? aspect.defaults;
      const inputs = captions.map((caption, i) => {
        const input = node('input');
        input.type = 'number';
        input.inputMode = 'decimal';
        input.min = '0';
        input.max = '180';
        input.step = 'any';
        input.required = true;
        input.value = limits[i];
        group.append(field(caption, input));
        return input;
      });
      panel.append(group);
      return { aspect, inputs };
    });
    readOrbs = () => {
      const values = {};
      for (const { aspect, inputs } of editable) {
        const limits = inputs.map(input => input.valueAsNumber);
        const invalid = inputs.find(input => !input.validity.valid);
        if (invalid || limits[0] > limits[1] || limits[2] > limits[3]) {
          (invalid ?? inputs[limits[0] > limits[1] ? 1 : 3]).focus();
          throw new Error(`${aspect.name}のオーブは、0°以上180°以下でタイトがルーズ以下になるように入力してください。`);
        }
        if (limits.some((value, i) => value !== aspect.defaults[i])) values[aspect.id] = limits;
      }
      draft.orbs = values;
    };
  }

  function patterns() {
    function check(label, enabled, onChange) {
      const checkbox = node('input');
      checkbox.type = 'checkbox';
      checkbox.checked = enabled;
      checkbox.addEventListener('change', () => onChange(checkbox.checked));
      const choice = field('', checkbox);
      choice.append(label);
      choice.className = 'toggle';
      panel.append(choice);
    }
    check('一覧を表示', draft.showPatterns, value => { draft.showPatterns = value; });
    for (const name of patternNames) check(name, draft.patternTypes.includes(name), value => {
      const types = new Set(draft.patternTypes);
      if (value) types.add(name);
      else types.delete(name);
      draft.patternTypes = [...types];
    });
  }

  function manage() {
    const files = new Set(store.savedFiles());
    const stored = [...bodiesById.values()].filter(body => body.number).map(body => ({
      body, files: asteroidFiles(body.number).filter(file => files.has(file)),
    })).filter(entry => entry.files.length);
    const available = node('p', `保存済みの小惑星データ ${formatBytes([...files].reduce((sum, file) => sum + asteroidSize(file), 0))}`);
    panel.append(available);
    if (!stored.length) panel.append(node('p', '保存済みの小惑星データはありません。'));
    for (const entry of stored) {
      const { body } = entry;
      const row = node('div');
      row.className = 'data-row';
      const description = node('div');
      description.append(node('strong', body.name), node('small', `${entry.files.map(asteroidPeriod).join(' / ')} · ${formatBytes(entry.files.reduce((sum, file) => sum + asteroidSize(file), 0))}`));
      const drop = node('button', '削除');
      drop.type = 'button';
      drop.setAttribute('aria-label', `${body.name}の天体暦を削除`);
      drop.addEventListener('click', async () => {
        if (managingData) return;
        const shared = stored.filter(item => item.body.id !== body.id && item.files.some(file => entry.files.includes(file)));
        const extra = shared.length ? `\n共通ファイルを使う天体：${shared.map(item => item.body.name).join('、')}` : '';
        if (!confirm(`${body.name}の保存済み天体暦を削除しますか？${extra}`)) return;
        managingData = true;
        section.disabled = apply.disabled = resetButton.disabled = true;
        drop.disabled = true;
        try {
          await remove(body.id, entry.files);
          render();
        } catch (error) {
          drop.disabled = false;
          message.hidden = false;
          message.textContent = error.message;
        } finally {
          managingData = false;
          section.disabled = apply.disabled = resetButton.disabled = false;
        }
      });
      row.append(description, drop);
      panel.append(row);
    }
  }

  function commitFields() {
    try {
      readOrbs?.();
      message.hidden = true;
      return true;
    } catch (error) {
      message.textContent = error.message;
      message.hidden = false;
      return false;
    }
  }

  function render() {
    panel.replaceChildren();
    readOrbs = undefined;
    message.hidden = true;
    ({ appearance, orbs, patterns, data: manage })[section.value]();
  }

  button.disabled = false;
  button.addEventListener('click', async () => {
    await store.refresh();
    draft = structuredClone(get());
    resetAll = false;
    section.value = 'appearance';
    render();
    dialog.showModal();
  });
  section.addEventListener('change', () => {
    if (!commitFields()) { section.value = 'orbs'; return; }
    render();
  });
  resetButton.addEventListener('click', () => {
    draft = defaultPreferences();
    resetAll = true;
    render();
    message.textContent = '閉じると表示設定が初期値に戻ります。';
    message.hidden = false;
  });
  apply.addEventListener('click', () => {
    if (!commitFields()) return;
    dialog.close();
    if (resetAll) reset();
    write(draft);
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!managingData) apply.click();
  });
  return { setBusy(busy) { button.disabled = busy; } };
}
