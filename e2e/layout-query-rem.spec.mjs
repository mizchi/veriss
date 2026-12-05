// Query lengths in rem and em (packages/veriss/test/query-rem.test.mjs): in a media query both are the initial font
// size (16px, whatever the root's); in a container query rem is the root element's font size. Every rectangle the
// analysis decides is the browser's, in Chromium, Firefox and WebKit, on both sides of each breakpoint.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
const reset = '*{box-sizing:border-box;margin:0;padding:0}body{margin:0}.doc{display:block}.g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.g>div{height:20px}';
const html = '<main class="doc"><div class="g"><div></div><div></div><div></div><div></div></div></main>';
const two = '{.g{grid-template-columns:repeat(2,minmax(0,1fr))}}';

async function compare(page, {css, widths}) {
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css: reset + css, defaultFontSize: 16, viewport: {min: Math.min(...widths), max: Math.max(...widths), height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).toBe('verified');
  let compared = 0;
  for (const width of widths) {
    await page.setViewportSize({width, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${reset}${css}</style></head><body>${html}</body></html>`);
    const rows = report.sizes.filter(s => s.rect && holds(s.range, width) && s.path.split('/').slice(1).every(seg => /^\d+$/.test(seg)));
    for (const row of rows) {
      const indices = row.path.split('/').slice(2).map(Number);
      const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, indices);
      const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(1 / 64);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(0);
}

const cases = [
  {name: 'container query in rem, default root', css: `.doc{container:doc / inline-size}@container doc (max-width: 34rem)${two}`, widths: [400, 544, 545, 700]},
  {name: 'container query in rem, 10px root', css: `html{font-size:10px}.doc{container:doc / inline-size}@container doc (width <= 34rem)${two}`, widths: [320, 340, 341, 544, 545]},
  {name: 'container query in rem, range syntax', css: `html{font-size:20px}.doc{container:doc / inline-size}@container doc (30rem < width)${two}`, widths: [320, 600, 601, 800]},
  {name: 'media query in rem, 10px root', css: `html{font-size:10px}@media (max-width: 34rem)${two}`, widths: [340, 341, 544, 545]},
  {name: 'media query in em, 20px root', css: `html{font-size:20px}@media (min-width: 34em)${two}`, widths: [543, 544, 680, 681]},
];
for (const c of cases) test(c.name, async ({page}) => compare(page, c));
