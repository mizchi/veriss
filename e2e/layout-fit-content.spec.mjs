// width: fit-content (and min-content / max-content) with the box's own px min-width and max-width in block flow, on a
// column flex item and on an absolute box with one inset: every rectangle the analysis decides is the browser's, in
// Chromium, Firefox and WebKit (packages/veriss/test/fit-content-width.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const reset = '*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}';
// The content: a wrapping row of three 60px items in padding 0 8px and a 1px border (min-content 78px, max-content 208px).
const content = '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:2px}.f{border:1px solid red;padding:0 8px}';
const html = '<div class="s"><div class="f"><div class="w"><i></i><i></i><i></i></div></div></div><div class="n" style="height:4px"></div>';
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
// WebKit rounds positions to 1/64px (LayoutUnit).
const slack = 2 / 64 + 1e-9;

async function compare(page, {css, widths, expected}) {
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css: reset + content + css, viewport: {min: Math.min(...widths), max: Math.max(...widths), height: {min: 400, max: 400}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).toBe(expected);
  let compared = 0;
  for (const width of widths) {
    await page.setViewportSize({width, height: 400});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${reset}${content}${css}</style></head><body>${html}</body></html>`);
    const rows = report.sizes.filter(s => s.rect && holds(s.range, width) && !s.box.includes('::') && s.path.split('/').slice(1).every(seg => /^\d+$/.test(seg)));
    for (const row of rows) {
      const indices = row.path.split('/').slice(2).map(Number);
      const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, indices);
      const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(slack);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(0);
}

const wide = [100, 119, 121, 150, 179, 181, 207, 209, 500];
const cases = [
  {name: 'fit-content, max-width 150px', css: '.f{width:fit-content;max-width:150px}', widths: wide, expected: 'verified'},
  {name: 'fit-content, max-width 130px, content-box', css: '.f{width:fit-content;max-width:130px;box-sizing:content-box}', widths: wide, expected: 'verified'},
  {name: 'fit-content, min-width 120px and max-width 180px', css: '.f{width:fit-content;min-width:120px;max-width:180px}', widths: [120, 150, 179, 181, 500], expected: 'verified'},
  {name: 'fit-content, min-width 120px (overflows below it)', css: '.f{width:fit-content;min-width:120px}', widths: [60, 100, 119, 121, 150, 207, 209, 500], expected: 'violated'},
  {name: 'fit-content, max-width below the min-content (content overflows)', css: '.f{width:fit-content;max-width:50px}.w i{flex:none}', widths: [100, 300], expected: 'violated'},
  {name: 'fit-content, min-width above the max-width', css: '.f{width:fit-content;min-width:200px;max-width:100px}', widths: [200, 300, 500], expected: 'verified'},
  {name: 'min-content, max-width 60px', css: '.f{width:min-content;max-width:60px}.w i{flex:none}', widths: [100, 300], expected: 'violated'},
  {name: 'max-content, min-width 300px', css: '.f{width:max-content;min-width:300px}', widths: [300, 500], expected: 'verified'},
  {name: 'column flex item, fit-content', css: '.s{display:flex;flex-direction:column}.f{width:fit-content}', widths: [60, 78, 100, 150, 207, 209, 500], expected: 'violated'},
  {name: 'column flex item, fit-content, centred with a max-width', css: '.s{display:flex;flex-direction:column;align-items:center}.f{width:fit-content;max-width:180px}', widths: wide, expected: 'verified'},
  {name: 'column flex item, fit-content, align-self end', css: '.s{display:flex;flex-direction:column}.f{width:fit-content;align-self:flex-end}', widths: [100, 150, 209, 500], expected: 'verified'},
  {name: 'absolute, one inset, fit-content', css: '.s{position:relative;height:40px}.f{position:absolute;top:0;left:10px;width:fit-content}', widths: [230, 300, 500], expected: 'verified'},
];
for (const c of cases) test(`${c.name}: rectangles match the browser`, async ({page}) => { await compare(page, c); });
