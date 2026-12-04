import { asteroidFile, asteroidFiles, asteroidPeriod, asteroidSize, formatBytes } from './asteroid-data.js';
import { bodiesById, bodyGroups } from './catalog.js';
import { symbol } from './chart.js';

const searchKey = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase();

export function createBodySettings({ store, getDay, selected, defaults, colorFor, onApply }) {
  const button = document.querySelector('#body-settings');
  const dialog = document.querySelector('#body-dialog');
  const search = document.querySelector('#body-search');
  const suggestions = document.querySelector('#body-search-suggestions');
  const category = document.querySelector('#body-category');
  const list = document.querySelector('#body-setting-list');
  const selectedList = document.querySelector('#body-selected-list');
  const count = document.querySelector('#body-setting-count');
  let draft;
  let matches = [];
  let active = -1;

  for (const { id, title } of bodyGroups) category.add(new Option(title, id));

  function isAvailable(body) {
    return !body.number || navigator.onLine || asteroidFiles(body.number).some(file => store.has(file));
  }

  function closeSuggestions() {
    suggestions.hidden = true;
    search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant');
    matches = [];
    active = -1;
  }

  function chooseSuggestion(match) {
    search.value = match.name;
    closeSuggestions();
    render();
  }

  function updateSuggestions() {
    closeSuggestions();
    const query = searchKey(search.value.trim());
    if (!query || document.activeElement !== search) return;
    const groups = bodyGroups.filter(group =>
      (!category.value || category.value === group.id) && group.entries.some(isAvailable));
    const entries = [
      ...groups.map(group => ({ name: group.title, detail: 'カテゴリ', keys: [group.title] })),
      ...[...bodiesById.values()].filter(body =>
        isAvailable(body) && (!category.value || body.tags.includes(category.value))).map(body => ({
        name: body.name, detail: body.number ? `(${body.number}) ${body.original}` : '',
        keys: [body.name, body.original, body.number],
      })),
    ];
    const rank = match => Math.min(...match.keys.map(value => {
      const term = searchKey(value);
      return term === query ? 0 : term.startsWith(query) ? 1 : term.includes(query) ? 2 : 3;
    }));
    matches = entries.map(entry => ({ ...entry, rank: rank(entry) }))
      .filter(entry => entry.rank < 3).sort((a, b) => a.rank - b.rank).slice(0, 7);
    suggestions.replaceChildren();
    for (const [index, match] of matches.entries()) {
      const option = document.createElement('li');
      option.id = `body-suggestion-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.append(match.name);
      if (match.detail) {
        const detail = document.createElement('small');
        detail.textContent = match.detail;
        option.append(detail);
      }
      option.addEventListener('pointerdown', event => event.preventDefault());
      option.addEventListener('click', () => chooseSuggestion(match));
      suggestions.append(option);
    }
    suggestions.hidden = !matches.length;
    search.setAttribute('aria-expanded', String(matches.length > 0));
  }

  function updateCount() {
    const day = getDay();
    const pending = new Set();
    if (day !== undefined && navigator.onLine) {
      for (const id of draft) {
        const number = bodiesById.get(id)?.number;
        const file = number && asteroidFile(number, day, store.has);
        if (file && !store.has(file)) pending.add(file);
      }
    }
    const bytes = [...pending].reduce((total, file) => total + asteroidSize(file), 0);
    const extra = !navigator.onLine ? ' · オフラインでは取得済みの小惑星のみ表示' :
      bytes ? ` · 未取得の合計 ${formatBytes(bytes)}` : '';
    count.textContent = `表示する項目 ${draft.size}件${extra}`;
    selectedList.replaceChildren();
    for (const [id, body] of bodiesById) {
      if (!draft.has(id) || !isAvailable(body)) continue;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = `${body.name} ×`;
      remove.setAttribute('aria-label', `${body.name}の表示をオフ`);
      remove.addEventListener('click', () => { draft.delete(id); render(); });
      selectedList.append(remove);
    }
  }

  function render() {
    const query = searchKey(search.value.trim());
    const day = getDay();
    const bodyChecks = [];
    const categoryChecks = [];
    function syncChecks() {
      for (const checkbox of bodyChecks) checkbox.checked = draft.has(checkbox.value);
      for (const { checkbox, available } of categoryChecks) {
        const checked = available.filter(body => draft.has(body.id)).length;
        checkbox.checked = checked === available.length;
        checkbox.indeterminate = checked > 0 && checked < available.length;
      }
      updateCount();
    }

    list.replaceChildren();
    for (const group of bodyGroups) {
      if (category.value && category.value !== group.id) continue;
      const available = group.entries.filter(isAvailable);
      const categoryMatches = searchKey(group.title).includes(query);
      const shown = categoryMatches ? available : available.filter(body =>
        [body.name, body.original, body.number].some(value => searchKey(value).includes(query)));
      if (!shown.length) continue;
      const fieldset = document.createElement('fieldset');
      fieldset.dataset.category = group.id;
      const legend = document.createElement('legend');
      const bulkLabel = document.createElement('label');
      bulkLabel.className = 'category-toggle';
      const bulk = document.createElement('input');
      bulk.type = 'checkbox';
      bulk.dataset.categoryCheck = group.id;
      bulk.setAttribute('aria-label', `${group.title}をまとめて切り替え`);
      bulk.addEventListener('change', () => {
        for (const body of available) {
          if (bulk.checked) draft.add(body.id);
          else draft.delete(body.id);
        }
        syncChecks();
      });
      categoryChecks.push({ checkbox: bulk, available });
      bulkLabel.append(bulk, group.title);
      legend.append(bulkLabel);
      fieldset.append(legend);
      for (const body of shown) {
        const files = body.number ? asteroidFiles(body.number) : [];
        const saved = files.filter(file => store.has(file));

        const label = document.createElement('label');
        label.className = 'body-choice';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = body.id;
        bodyChecks.push(checkbox);
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) draft.add(body.id);
          else draft.delete(body.id);
          syncChecks();
        });
        const title = document.createElement('span');
        title.append(body.name);
        if (body.number) {
          const file = day === undefined ? undefined : asteroidFile(body.number, day, store.has);
          const state = document.createElement('small');
          const chunks = [`(${body.number}) ${body.original}`];
          if (saved.length) chunks.push(`取得済み ${saved.map(asteroidPeriod).join(' / ')}`);
          if (day !== undefined && !file) chunks.push('描画日時は対応期間外');
          else if (!file ? !saved.length : !store.has(file)) {
            const bytes = file ? asteroidSize(file) : undefined;
            chunks.push(bytes ? `未取得 · ${formatBytes(bytes)}` : '未取得');
          }
          state.textContent = chunks.join(' · ');
          title.append(state);
        }
        label.append(checkbox, symbol(body.id, 0, 0, 22, colorFor(body.id)), title);
        fieldset.append(label);
      }
      list.append(fieldset);
    }
    if (!list.childElementCount) list.textContent = '該当する天体がありません。';
    syncChecks();
  }

  button.disabled = false;
  button.addEventListener('click', async () => {
    await store.refresh();
    draft = new Set(selected());
    search.value = '';
    category.value = '';
    closeSuggestions();
    render();
    dialog.showModal();
  });
  search.addEventListener('input', () => { render(); updateSuggestions(); });
  search.addEventListener('focus', updateSuggestions);
  dialog.addEventListener('click', event => {
    if (event.target !== search && !suggestions.contains(event.target)) closeSuggestions();
  });
  dialog.addEventListener('pointercancel', closeSuggestions);
  search.addEventListener('keydown', event => {
    if (event.isComposing || !matches.length) return;
    if (event.key === 'Tab') {
      closeSuggestions();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeSuggestions();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = active < 0 ? (event.key === 'ArrowDown' ? 0 : matches.length - 1) :
        (active + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      suggestions.children[active]?.setAttribute('aria-selected', 'false');
      active = next;
      const option = suggestions.children[active];
      option.setAttribute('aria-selected', 'true');
      search.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      chooseSuggestion(matches[active]);
    }
  });
  category.addEventListener('change', () => { closeSuggestions(); render(); });
  document.querySelector('#body-reset').addEventListener('click', () => {
    draft = defaults();
    closeSuggestions();
    render();
  });
  dialog.addEventListener('close', () => { closeSuggestions(); onApply(draft); });
  for (const event of ['online', 'offline']) {
    window.addEventListener(event, async () => {
      await store.refresh();
      if (dialog.open) { render(); updateSuggestions(); }
    });
  }
  return { setBusy(busy) { button.disabled = busy; } };
}
