// Generic listing page: search, filter chips, secondary select, sort, skeletons, empty state, detail modal, URL state.
import { load, recent } from './data.js';
import { track } from './track.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { observeReveals, markReady } from './layout.js';
import { $, $$, debounce, esc, uniq } from './ui.js';

/**
 * cfg = {
 *   source: 'projects',                       // key in data.js loaders
 *   idKey: 'slug',                            // what ?v= and data-open carry
 *   search: (item) => 'text to match',
 *   chips: { label: 'Category', get: (item) => 'value' } | null,       // single-value filter, shown as buttons
 *   select: { label: 'Technology', get: (item) => ['a','b'] } | null,  // multi-value filter, shown as <select>
 *   sorts: [{ id, label, fn(a,b) }],          // first one is the default
 *   card: (item, {eager}) => html,  grid: 'cards' | 'cards cards-badges' | 'timeline',
 *   modal: (item) => html, modalWide: bool, trackType: 'project_view' | null, noun: 'projects'
 * }
 */
export function initListing(cfg) {
  const root = $('#listing');
  const state = { items: [], q: '', chip: '', sel: '', sort: cfg.sorts[0].id };
  const url = new URLSearchParams(location.search);
  state.q = url.get('q') || ''; state.chip = url.get('cat') || ''; state.sel = url.get('tag') || '';
  if (cfg.sorts.some((s) => s.id === url.get('sort'))) state.sort = url.get('sort');

  root.innerHTML = `
    <div class="toolbar" role="search">
      <div class="search"><span class="sr-only"><label for="q">Search ${cfg.noun}</label></span>${icon('search')}<input id="q" type="search" placeholder="Search ${cfg.noun}…" autocomplete="off" value="${esc(state.q)}"></div>
      <div class="toolbar-row">
        ${cfg.select ? `<label class="sr-only" for="sel">${cfg.select.label}</label><select class="field" id="sel"></select>` : '<span></span>'}
        <label class="sr-only" for="sort">Sort</label>
        <select class="field" id="sort">${cfg.sorts.map((s) => `<option value="${s.id}" ${s.id === state.sort ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select>
      </div>
      ${cfg.chips ? '<div class="filter-chips" id="chips" role="group" aria-label="Filter by ' + esc(cfg.chips.label.toLowerCase()) + '"></div>' : ''}
    </div>
    <h2 class="sr-only">Results</h2>
    <p class="result-count" id="count" aria-live="polite"></p>
    <div id="grid" class="${cfg.grid === 'timeline' ? 'timeline' : cfg.grid}" ></div>`;

  const grid = $('#grid', root), count = $('#count', root);
  const showSkeleton = () => { if (cfg.skeleton) grid.innerHTML = cfg.skeleton; };
  showSkeleton();

  const sync = () => {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q); if (state.chip) p.set('cat', state.chip); if (state.sel) p.set('tag', state.sel);
    if (state.sort !== cfg.sorts[0].id) p.set('sort', state.sort);
    const v = new URLSearchParams(location.search).get('v'); if (v) p.set('v', v);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  };

  function buildFilters() {
    if (cfg.chips) {
      const counts = new Map();
      state.items.forEach((i) => { const k = cfg.chips.get(i); if (k) counts.set(k, (counts.get(k) || 0) + 1); });
      const all = `<button class="filter-chip" type="button" data-chip="" aria-pressed="${!state.chip}">All <small>${state.items.length}</small></button>`;
      $('#chips', root).innerHTML = all + [...counts].sort((a, b) => b[1] - a[1])
        .map(([k, n]) => `<button class="filter-chip" type="button" data-chip="${esc(k)}" aria-pressed="${state.chip === k}">${esc(k)} <small>${n}</small></button>`).join('');
      if (state.chip && !counts.has(state.chip)) state.chip = '';
    }
    if (cfg.select) {
      const values = uniq(state.items.flatMap(cfg.select.get)).sort((a, b) => a.localeCompare(b));
      $('#sel', root).innerHTML = `<option value="">${esc(cfg.select.label)}: all</option>` + values.map((v) => `<option value="${esc(v)}" ${v === state.sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
      if (state.sel && !values.includes(state.sel)) state.sel = '';
    }
  }

  function visible() {
    const q = state.q.trim().toLowerCase();
    const sort = cfg.sorts.find((s) => s.id === state.sort);
    return state.items
      .filter((i) => (!q || cfg.search(i).toLowerCase().includes(q)) && (!state.chip || cfg.chips.get(i) === state.chip) && (!state.sel || cfg.select.get(i).includes(state.sel)))
      .sort(sort.fn);
  }

  function render() {
    const list = visible();
    count.textContent = `${list.length} of ${state.items.length} ${cfg.noun}`;
    if (!state.items.length) { grid.className = ''; grid.innerHTML = `<div class="empty"><h3>Nothing here yet</h3><p>New ${esc(cfg.noun)} will appear here soon.</p></div>`; return; }
    if (!list.length) {
      grid.className = '';
      grid.innerHTML = `<div class="empty"><h3>No ${esc(cfg.noun)} match your search</h3><p>Try a different keyword or clear the filters.</p><button class="btn btn-ghost btn-sm" type="button" data-reset>Reset filters</button></div>`;
      return;
    }
    grid.className = cfg.grid === 'timeline' ? 'timeline' : cfg.grid;
    grid.innerHTML = list.map((i, n) => cfg.card(i, { eager: n < 2 })).join('');
    observeReveals(grid);
  }

  function open(id, fromUrl) {
    const item = state.items.find((i) => String(i[cfg.idKey]) === id);
    if (!item) return;
    const p = new URLSearchParams(location.search); p.set('v', id);
    history.replaceState(null, '', location.pathname + '?' + p);
    if (!fromUrl && cfg.trackType) track(cfg.trackType, String(item[cfg.idKey]));
    openModal(cfg.modal(item), { wide: cfg.modalWide, label: item[cfg.titleKey] || 'Details', onClose: () => { const q2 = new URLSearchParams(location.search); q2.delete('v'); history.replaceState(null, '', location.pathname + (q2.toString() ? '?' + q2 : '')); } });
  }

  /* events */
  $('#q', root).addEventListener('input', debounce((e) => { state.q = e.target.value; sync(); render(); }, 160));
  $('#sort', root).addEventListener('change', (e) => { state.sort = e.target.value; sync(); render(); });
  $('#sel', root)?.addEventListener('change', (e) => { state.sel = e.target.value; sync(); render(); });
  root.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-chip]');
    if (chip) { state.chip = chip.dataset.chip; $$('.filter-chip', root).forEach((b) => b.setAttribute('aria-pressed', String(b === chip))); sync(); render(); return; }
    if (e.target.closest('[data-reset]')) { state.q = state.chip = state.sel = ''; $('#q', root).value = ''; if ($('#sel', root)) $('#sel', root).value = ''; buildFilters(); sync(); render(); return; }
    const card = e.target.closest('[data-open]');
    if (card) open(card.dataset.open, false);
  });

  /* data */
  let first = true;
  const onData = (rows) => {
    state.items = recent(cfg.source, rows);
    buildFilters(); render();
    if (first) {
      first = false;
      const v = new URLSearchParams(location.search).get('v'); if (v) open(v, true);
      markReady();
    }
  };
  load(cfg.source, onData).catch(() => {
    grid.className = '';
    grid.innerHTML = `<div class="error-box" role="alert"><span>Could not load ${esc(cfg.noun)}. Check your connection and try again.</span><button class="btn btn-ghost btn-sm" type="button" data-retry>Retry</button></div>`;
    $('[data-retry]', grid).addEventListener('click', () => location.reload());
    markReady();
  });
}
