// Inline auto margins on a grid item. With an auto width the item is shrink-to-fit in its area (fit-content
// min(max-content, max(min-content, area)), then a px max-width, then a px min-width), and the auto margins take the
// room left of it, none of it when that is negative. With a math width (the page container
// min(100% - 2 * gutter, max)), also clamped by px bounds, they take the room left of that width, piece by piece. Every rectangle the analysis
// decides is the browser's, at viewport widths on both sides of each break (packages/veriss/test/grid-item-auto-margins.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
const reset = '*{box-sizing:border-box;margin:0}body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}.f{border:1px solid red;padding:0 8px}';
const item = '<div class="f"><div class="w"><i></i><i></i><i></i></div></div>'; // min-content 78px, max-content 208px

const cases = [
  {name: 'margin: 0 auto', css: '.f{margin:0 auto}'},
  {name: 'margin-left: auto', css: '.f{margin-left:auto}'},
  {name: 'margin-right: auto', css: '.f{margin-right:auto}'},
  {name: 'margin-left: auto, margin-right: 10px', css: '.f{margin-left:auto;margin-right:10px}'},
  {name: 'margin: 0 auto, max-width: 150px', css: '.f{margin:0 auto;max-width:150px}'},
  {name: 'margin: 0 auto, max-width: 50px', css: '.f{margin:0 auto;max-width:50px}'},
  {name: 'margin: 0 auto, min-width: 120px', css: '.f{margin:0 auto;min-width:120px}'},
  {name: 'margin: 0 auto, max-width: 150px, content-box', css: '.f{margin:0 auto;max-width:150px;box-sizing:content-box}'},
  {name: 'margin: 0 auto in a px column', css: '.s{grid-template-columns:40px minmax(0,1fr);column-gap:10px}.f{grid-column:2;margin:0 auto}'},
  {name: 'margin: 0 auto, an empty item', css: '.f{margin:0 auto;height:10px}', html: '<div class="f"></div>'},
  {name: 'width: min(100% - 40px, 300px)', css: '.s{grid-template-columns:minmax(0,1fr)}.f{width:min(100% - 40px,300px);margin:0 auto}'},
  {name: 'width: min(100% - 2 * clamp(10px, 4vw, 30px), 300px)', css: '.s{grid-template-columns:minmax(0,1fr)}.f{width:min(100% - 2 * clamp(10px, 4vw, 30px), 300px);margin-inline:auto}'},
  {name: 'width: calc(50% + 10px), margin-left: auto', css: '.s{grid-template-columns:minmax(0,1fr)}.f{width:calc(50% + 10px);margin-left:auto}'},
  // A percentage or math width with px bounds (the page container width: 100%; max-width: 1120px; margin-inline: auto).
  {name: 'width: 100%, max-width: 300px', css: '.s{grid-template-columns:minmax(0,1fr)}.f{width:100%;max-width:300px;margin-inline:auto;height:4px;border:0}', html: '<div class="f"></div>'},
  {name: 'width: calc(100% - 20px), min-width: 200px', css: '.s{grid-template-columns:minmax(0,1fr)}.f{width:calc(100% - 20px);min-width:200px;margin-left:auto;height:4px;border:0}', html: '<div class="f"></div>'},
  {name: 'width: 50%, max-width: 300px, min-width: 120px', css: '.s{grid-template-columns:minmax(0,1fr)}.f{width:50%;max-width:300px;min-width:120px;margin:0 auto;height:4px;border:0}', html: '<div class="f"></div>'},
];
const unknowns = [
  {name: 'rtl', css: '.s{direction:rtl;grid-template-columns:minmax(0,1fr)}.f{margin:0 auto}'},
  {name: 'a percentage max-width', css: '.s{grid-template-columns:minmax(0,1fr)}.f{margin:0 auto;max-width:50%}'},
  {name: 'an aspect-ratio', css: '.s{grid-template-columns:minmax(0,1fr)}.f{margin:0 auto;aspect-ratio:2/1}'},
  {name: 'text with no max-content contract', css: '.s{grid-template-columns:minmax(0,1fr)}.f{margin:0 auto}', html: '<div class="f">Some text</div>'},
];

for (const c of cases) test(c.name, async ({page}) => {
  const html = `<div class="s">${c.html ?? item}</div>`, css = reset + c.css;
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css, viewport: {min: 50, max: 800, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).not.toBe('unknown');
  let compared = 0;
  for (const width of [60, 100, 150, 250, 300, 500, 800]) {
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
  const report = analyzeHTML(`<html lang="en"><body><div class="s">${c.html ?? item}</div></body></html>`, {name: 'Case', css: reset + c.css, viewport: {min: 50, max: 800, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status).toBe('unknown');
});
