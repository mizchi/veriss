// A grid with no explicit columns (grid-template-columns: none, no grid-template-areas) flowing by rows puts its items
// in one implicit column sized by grid-auto-columns, auto by default: minmax(auto, auto) (Grid §7.6, §12). With
// justify-content: normal it stretches to the container, or to the widest minimum contribution of its items where that
// is wider (the grid overflows); with justify-content: start it is the max-content width capped by the container.
// Every rectangle the analysis decides is the browser's, in Chromium, Firefox and WebKit
// (packages/veriss/test/grid-implicit-column.test.mjs). What would add columns or size the implicit one otherwise
// (grid-auto-columns, grid-auto-flow: column, an item placed past column 1, grid-template-areas, a generated item, text
// with no measured width) stays Unknown.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
const reset = '*{box-sizing:border-box}body{margin:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid}.a,.b{display:block;height:20px}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}';
const w = '<div class="w"><i></i><i></i><i></i></div>'; // min-content 60px, max-content 190px

export const cases = [
  {name: 'gap only: one stretched column', css: '.s{gap:24px;padding:16px}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'margins and padding on the items', css: '.s{row-gap:8px}.a{margin:0 12px;padding:0 7px}.b{margin-left:30px}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'an item wider than the container widens the column', css: '.s{gap:10px}.b{width:450px}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'columns from a media query only', css: '.s{gap:10px}@media (min-width:500px){.s{grid-template-columns:minmax(0,1fr) 120px}}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'place-items: center in a fixed-size button', css: '.s{place-items:center;width:36px;height:36px;padding:0;border:1px solid #000}.s svg{display:block;width:18px;height:18px}.s .hide{display:none}', html: '<svg viewBox="0 0 20 20"></svg><svg class="hide" viewBox="0 0 20 20"></svg>'},
  {name: 'justify-items: end', css: '.s{justify-items:end;gap:4px}.a{width:70px}.b{width:90px}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'justify-content: start: the max-content width', css: '.s{justify-content:start}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'an inline-grid item, blockified', css: '.s{gap:6px}.s .g{display:inline-grid;height:10px}', html: '<div class="g"><div class="a"></div></div><div class="b"></div>'},
];
export const unknowns = [
  {name: 'grid-auto-columns', css: '.s{grid-auto-columns:100px}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'grid-auto-flow: column', css: '.s{grid-auto-flow:column}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'an item in column 2', css: '.b{grid-column:2}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'grid-template-areas without columns', css: '.s{grid-template-areas:"x" "y"}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'a generated ::before item', css: '.s::before{content:"a long generated label"}', html: '<div class="a"></div>'},
  {name: 'text with no measured width', css: '', html: '<div class="a">Some words</div>'},
];

for (const c of cases) test(c.name, async ({page}) => {
  const html = `<div class="s">${c.html}</div>`, css = reset + c.css;
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css, viewport: {min: 300, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).not.toBe('unknown');
  let compared = 0;
  for (const width of [300, 400, 600]) {
    await page.setViewportSize({width, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css}</style></head><body>${html}</body></html>`);
    for (const row of report.sizes.filter(s => s.rect && holds(s.range, width))) {
      const indices = row.path.split('/').slice(2).map(Number);
      const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, indices);
      const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(1 / 64);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(0);
});

for (const c of unknowns) test(`stays Unknown: ${c.name}`, () => {
  const report = analyzeHTML(`<html lang="en"><body><div class="s">${c.html}</div></body></html>`, {name: 'Case', css: reset + c.css, viewport: {min: 300, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status).toBe('unknown');
});
