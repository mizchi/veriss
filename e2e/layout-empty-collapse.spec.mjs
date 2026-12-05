// An empty block (no content, no padding or border, auto height) lets its top and bottom margins collapse together
// and with its neighbours' (CSS 2.2 §8.3.1): the next sibling starts the largest of all those margins below the
// previous one, and the empty box's top sits where it would with a bottom border. Every rectangle the analysis decides
// is the browser's, in Chromium, Firefox and WebKit (packages/veriss/test/empty-collapse.test.mjs). An empty box with a
// border, or one that establishes a formatting context (flex, grid, flow-root, overflow), does not collapse through.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
const reset = 'body{margin:0}.p{display:block;padding:10px 0;border:1px solid #000}.a,.b,.c{display:block;height:20px}';

export const cases = [
  {name: 'empty between two blocks, its margins largest', css: '.a{margin-bottom:10px}.e{display:block;margin:30px 0 15px}.b{margin-top:5px}', html: '<div class="a"></div><div class="e"></div><div class="b"></div>'},
  {name: 'empty between two blocks, a neighbour largest', css: '.a{margin-bottom:40px}.e{display:block;margin:30px 0 15px}.b{margin-top:5px}', html: '<div class="a"></div><div class="e"></div><div class="b"></div>'},
  {name: 'empty with only a bottom margin', css: '.e{display:block;margin-bottom:25px}.b{margin-top:5px}', html: '<div class="a"></div><div class="e"></div><div class="b"></div>'},
  {name: 'two empty boxes in a row', css: '.a{margin-bottom:4px}.e{display:block;margin:12px 0 3px}.f{display:block;margin:7px 0 18px}.b{margin-top:6px}', html: '<div class="a"></div><div class="e"></div><div class="f"></div><div class="b"></div>'},
  {name: 'empty first child in a padded container', css: '.e{display:block;margin:8px 0 14px}.b{margin-top:5px}', html: '<div class="e"></div><div class="b"></div>'},
  {name: 'empty last child in a padded container', css: '.a{margin-bottom:6px}.e{display:block;margin:9px 0 16px}', html: '<div class="a"></div><div class="e"></div>'},
  // Not self-collapsing: a border on either side, or a box that establishes a formatting context. Its margins stay
  // apart (each collapses with its own neighbour only), like any box with content, at a height of 0 (or its border).
  ...[['a bottom border', 'display:block;border-bottom:2px solid #000'], ['display: flex', 'display:flex'], ['display: grid', 'display:grid'], ['overflow: hidden', 'display:block;overflow:hidden']]
    .map(([what, decl]) => ({name: `an empty box with ${what} keeps its margins apart`, css: `.a{margin-bottom:10px}.e{${decl};margin:30px 0 15px}.b{margin-top:5px}`, html: '<div class="a"></div><div class="e"></div><div class="b"></div>'})),
  {name: 'an empty list item with no marker', css: '.a{margin-bottom:5px}.e{display:list-item;list-style-type:none;margin:20px 0 13px}.b{margin-top:5px}', html: '<div class="a"></div><div class="e"></div><div class="b"></div>'},
  {name: 'an empty box of height 0', css: '.a{margin-bottom:5px}.e{display:block;height:0;margin:20px 0 13px}.b{margin-top:5px}', html: '<div class="a"></div><div class="e"></div><div class="b"></div>'},
  {name: 'two empty boxes of height 0 and auto', css: '.a{margin-bottom:4px}.e{display:block;height:0;margin:12px 0 3px}.f{display:block;margin:7px 0 18px}.b{margin-top:6px}', html: '<div class="a"></div><div class="e"></div><div class="f"></div><div class="b"></div>'},
  {name: 'an empty box with a min-height keeps its margins apart', css: '.a{margin-bottom:10px}.e{display:block;min-height:10px;margin:30px 0 15px}.b{margin-top:5px}', html: '<div class="a"></div><div class="e"></div><div class="b"></div>'},
  {name: 'a box whose child has a height in every variant', css: '.a{margin-bottom:5px}.e{display:block;margin:20px 0 13px}.f{display:block;height:10px}@media (min-width:500px){.f{height:12px}}.b{margin-top:5px}', html: '<div class="a"></div><div class="e"><div class="f"></div></div><div class="b"></div>'},
  {name: 'only empty children', css: '.e{display:block;margin:9px 0 3px}.f{display:block;margin:2px 0 12px}', html: '<div class="e"></div><div class="f"></div>'},
];

for (const c of cases) test(c.name, async ({page}) => {
  const html = `<div class="p">${c.html}</div><div class="c"></div>`, css = reset + c.css;
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css, viewport: {min: 400, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).toBe('verified');
  let compared = 0;
  for (const width of [400, 600]) {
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
