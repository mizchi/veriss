import {fitFrames} from './fit.mjs';
const panels = [...document.querySelectorAll('[data-panel]')];
const choices = [...document.querySelectorAll('[data-case]')];
function select(id) {
  const panel = panels.find(p => p.id === id);
  if (!panel) return;
  for (const p of panels) {
    p.hidden = p !== panel;
    for (const stage of p.querySelectorAll('.fit')) {
      const iframe = stage.querySelector('iframe');
      if (p === panel && !iframe) stage.append(stage.querySelector('template').content.cloneNode(true));
      if (p !== panel) iframe?.remove();
    }
  }
  for (const a of choices) {
    if (a.hash.slice(1) === id) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  }
}
select(panels.some(p => '#' + p.id === location.hash) ? location.hash.slice(1) : panels[0].id);
for (const a of choices) a.addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  select(a.hash.slice(1));
  if (location.hash !== a.hash) history.pushState(null, '', a.hash);
});
window.addEventListener('hashchange', () => select(location.hash.startsWith('#case-') ? location.hash.slice(1) : panels[0].id));
fitFrames();

const catalog = document.querySelector('.catalog-body');
const groups = [...catalog.querySelectorAll('section')];
const rows = [...catalog.querySelectorAll('tbody tr')];
const q = document.getElementById('q');
const hits = document.getElementById('hits');
const kinds = [['ok','検査可'], ['part','一部'], ['spec','仕様のみ'], ['diff','差を報告'], ['unk','Unknown / 拒否']];
document.getElementById('legend').innerHTML = kinds.map(([k, w]) =>
  `<span class="v v-${k}">${w} · ${catalog.querySelectorAll('.v-' + k).length}</span>`).join('');
function filter() {
  const query = q.value.trim().toLowerCase();
  let count = 0;
  for (const row of rows) {
    row.hidden = Boolean(query && !row.textContent.toLowerCase().includes(query));
    if (!row.hidden) count++;
  }
  for (const section of groups) section.hidden = Boolean(query && !section.querySelector('tbody tr:not([hidden])'));
  for (const a of document.querySelectorAll('.rail a')) {
    a.hidden = document.getElementById(decodeURIComponent(a.hash.slice(1)))?.hidden ?? false;
  }
  catalog.classList.toggle('filtering', Boolean(query));
  hits.textContent = !query ? '' : count ? `${count} 行が一致` : '一致するルールがありません';
}
q.addEventListener('input', filter);
for (const a of document.querySelectorAll('.case .rule-link')) a.addEventListener('click', () => {
  q.value = '';
  filter();
});
filter();
