// Where place() (Grid §8.5) puts each item of generated grids, against the browser: sparse and dense, by rows and by
// columns, with items locked to a row, a column, both or neither. A grid it does not model throws and is not compared: so
// do those where Chromium passes over a free cell (grid-cursor.ts), against the specification.
import {test, expect} from '@playwright/test';
import {place} from '../packages/veriss/src/layout/grid.ts';

function random(seed) {
  return n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * n); };
}
function generate(flow, count) {
  const pick = random(1);
  return Array.from({length: count}, () => {
    const columns = 2 + pick(4), rows = 2 + pick(4), explicitRows = flow.startsWith('column') || pick(2) ? rows : undefined;
    const axis = n => {
      const kind = pick(6);
      if (kind < 3) return 'auto';
      if (kind === 3) return `span ${1 + pick(Math.min(n, 3))}`;
      const start = 1 + pick(n);
      return kind === 4 ? String(start) : `${start} / span ${1 + pick(Math.min(3, n - start + 1))}`;
    };
    return {flow, columns, explicitRows, items: Array.from({length: 2 + pick(6)}, () => [axis(rows), axis(columns)])};
  });
}
// Row-locked items in a dense grid: the hole before an earlier one is filled.
const written = {'row dense': [{flow: 'row dense', columns: 5, items: [['1', '2'], ['1', 'span 2'], ['1', 'auto']]}]};

const model = grid => {
  try {
    return place(grid.items.map(([row, column], box) => ({box, style: {'grid-row': row, 'grid-column': column}})), grid.columns,
      {explicitRows: grid.explicitRows, dense: grid.flow.endsWith('dense'), columnFlow: grid.flow.startsWith('column')})
      .sort((a, b) => a.box - b.box).map(p => [p.row, p.start, p.rowSpan, p.span].join());
  } catch { return null; }
};
const markup = grid => `<div class="g" style="width:${grid.columns * 10}px;grid-template-columns:repeat(${grid.columns},10px);${grid.explicitRows ? `grid-template-rows:repeat(${grid.explicitRows},10px);` : ''}grid-auto-flow:${grid.flow}">`
  + grid.items.map(([row, column]) => `<i style="grid-row:${row};grid-column:${column}"></i>`).join('') + '</div>';

for (const flow of ['row', 'row dense', 'column', 'column dense']) test(`grid-auto-flow: ${flow}`, async ({page}) => {
  const grids = [...written[flow] ?? [], ...generate(flow, 3000)];
  await page.setContent('<!doctype html><style>.g{display:grid;position:absolute;left:0;top:0;grid-auto-rows:10px}</style>' + grids.map(markup).join(''));
  const browser = await page.evaluate(() => [...document.querySelectorAll('.g')].map(g => [...g.children].map(item => { const r = item.getBoundingClientRect(); return [r.top / 10, r.left / 10, r.height / 10, r.width / 10].join(); })));
  let compared = 0;
  const differing = [];
  grids.forEach((grid, i) => {
    const placed = model(grid);
    if (!placed) return;
    compared++;
    if (placed.join(' ') !== browser[i].join(' ')) differing.push({...grid, model: placed, browser: browser[i]});
  });
  expect(differing.slice(0, 3), `${differing.length} of ${compared} grids differ`).toEqual([]);
  expect(compared).toBeGreaterThan(1500);
});
