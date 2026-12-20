// Nested L1 (models/lean/L1/Nest.lean) against the browsers: random nested configurations drawn at several widths, every
// border box (items and the items of their children) compared with the Lean oracle's exact box. The Lean layout of an item
// does not look at its children, so agreement here is the browsers showing that, in L1, a child never resizes or moves
// its item or the item's siblings. Skipped where Lean is not installed.
import { test, expect } from '@playwright/test';
import { nestedCSS, nestedHTML, randomNested } from '../models/layout/nest.mjs';
import { leanOracle, fracToNumber } from '../models/lean/oracle.mjs';

const { skip, run } = leanOracle();
const widths = [0, 37, 120, 333, 640];
for (const depth of [1, 2, 3]) test(`nested L1, depth ${depth}: the Lean boxes are the browser's`, async ({ page }) => {
  test.skip(Boolean(skip), String(skip));
  const configs = Array.from({ length: 60 }, (_, i) => randomNested(i + 1, { depth }));
  const out = run(configs.flatMap(config => widths.map(W => ({ config, W }))));
  const misses = [];
  let compared = 0;
  for (const [i, c] of configs.entries()) for (const [j, W] of widths.entries()) {
    const want = out[i * widths.length + j];
    if (!Array.isArray(want)) { misses.push(`seed ${i + 1} W ${W}: Lean says outside L1 (${want.outside})`); continue; }
    await page.setContent(`<!doctype html><style>*{margin:0;padding:0;border:0;box-sizing:border-box}.c{width:${W}px}${nestedCSS(c)}</style>${nestedHTML(c)}`);
    const got = await page.evaluate(() => { const o = document.querySelector('.c').getBoundingClientRect(); return [...document.querySelectorAll('.c div')].map(e => { const r = e.getBoundingClientRect(); return [r.x - o.x, r.y - o.y, r.width, r.height]; }); });
    expect(got.length).toBe(want.length);
    want.forEach((b, k) => {
      compared++;
      const exp = ['x', 'y', 'w', 'h'].map(key => fracToNumber(b[key]));
      const idx = b.ok ? [0, 1, 2, 3] : [2, 3];
      // WebKit floors each distributed space to 1/64px, and the floors add up along a line and down the nesting.
      const tol = n => n < 2 ? 0.05 + k / 64 : 0.05;
      if (idx.some(n => Math.abs(exp[n] - got[k][n]) > tol(n))) misses.push(`seed ${i + 1} W ${W} box ${k}: Lean ${exp.map(v => +v.toFixed(3))} browser ${got[k].map(v => +v.toFixed(3))}`);
    });
  }
  expect(misses.slice(0, 8).join('\n')).toBe('');
  expect(compared).toBeGreaterThan(configs.length * widths.length);
});
