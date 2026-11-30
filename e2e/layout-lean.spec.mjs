// The Lean definition of L1 stage 2 (models/lean: item edges, Flex max-width, flex-wrap) against the browsers: random
// configurations drawn at several container widths, every border box compared with the Lean oracle's exact box
// (sizes within 0.05px; positions within 0.05px + 1/64px per preceding item). Skipped where Lean is not installed.
import {test, expect} from '@playwright/test';
import {toCSS, toHTML} from '../models/layout/spec.mjs';
import {randomGrid2, randomFlex2} from '../models/layout/random.mjs';
import {leanOracle, fracToNumber} from '../models/lean/oracle.mjs';

const {skip, run} = leanOracle();
const widths = [0, 37, 120, 333, 640];
const families = [['grid', s => randomGrid2(s)], ['flex', s => randomFlex2(s)], ['flex max', s => randomFlex2(s, {max: true})], ['flex wrap', s => randomFlex2(s, {max: true, wrap: true})]];
for (const [kind, make] of families) {
  test(`L1 stage 2 ${kind}: the Lean boxes are the browser's`, async ({page}) => {
    test.skip(Boolean(skip), String(skip));
    const configs = Array.from({length: 60}, (_, i) => make(i + 1));
    const out = run(configs.flatMap(config => widths.map(W => ({config, W}))));
    const misses = [];
    for (const [i, c] of configs.entries()) for (const [j, W] of widths.entries()) {
      const want = out[i * widths.length + j];
      if (!Array.isArray(want)) { misses.push(`seed ${i + 1} W ${W}: Lean says outside L1 (${want.outside})`); continue; }
      await page.setContent(`<!doctype html><style>*{margin:0;padding:0;border:0;box-sizing:border-box}.c{width:${W}px}${toCSS(c)}</style>${toHTML(c)}`);
      const got = await page.evaluate(() => { const o = document.querySelector('.c').getBoundingClientRect(); return [...document.querySelectorAll('.c > div')].map(e => { const r = e.getBoundingClientRect(); return [r.x - o.x, r.y - o.y, r.width, r.height]; }); });
      want.forEach((b, k) => {
        const exp = ['x', 'y', 'w', 'h'].map(key => fracToNumber(b[key]));
        const idx = b.ok ? [0, 1, 2, 3] : [2, 3];
        // WebKit floors each distributed space to 1/64px and the floors accumulate along a line, so positions drift by up to 1/64 per item.
        const tol = n => n < 2 ? 0.05 + k / 64 : 0.05;
        if (idx.some(n => Math.abs(exp[n] - got[k][n]) > tol(n))) misses.push(`seed ${i + 1} W ${W} item ${k}: Lean ${exp.map(v => +v.toFixed(3))} browser ${got[k].map(v => +v.toFixed(3))}\n  ${toCSS(c)}`);
      });
    }
    expect(misses.slice(0, 5).join('\n')).toBe('');
  });
}
