// A repeat(auto-fill | auto-fit, …) grid inside a bare fr column, against the browser: the card positions and widths,
// and whether the page overflows.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v).split('/').reduce((a, b) => a / b), value = (e, w) => Number(n(e.coefficient)) * w + Number(n(e.constant));
const lists = ['repeat(auto-fill,300px)', 'repeat(auto-fill,minmax(300px,1fr))', 'repeat(auto-fit,minmax(120px,1fr))', 'repeat(auto-fit,200px)', 'repeat(auto-fill,minmax(min(300px,100%),1fr))', 'repeat(auto-fit,minmax(min(150px,100%),1fr))'];
const outers = ['', 'grid-template-columns:1fr', 'grid-template-columns:100px 1fr', 'grid-template-columns:1fr 2fr'];
// (A max-width sets the number of tracks: Unknown, or the analysis would pass a grid that overflows.)
const items = ['', '.g{max-width:350px}', '.g{min-width:250px}', '.b{width:60px}', '.b{width:260px}', '.b{width:260px}.c{min-width:0}'];
test('a nested auto-fill grid is as wide as in the browser', async ({page}) => {
  test.setTimeout(180_000);
  let compared = 0, overflowing = 0, decided = 0;
  for (const list of lists) for (const outer of outers) for (const item of items) for (const edge of ['', 'padding:0 8px;gap:10px']) {
    const css = `body{margin:0}.o{display:grid;${outer}}.g{display:grid;grid-template-columns:${list};${edge}}.b{height:9px}${item}`;
    const html = `<html lang="en"><body><div class="o">${/ /.test(outer.split(':')[1] ?? '') ? '<div class="s"></div>' : ''}<div class="g">${[0, 1, 2].map(i => `<div class="c c${i}"><div class="b"></div></div>`).join('')}</div></div></body></html>`;
    const report = analyzeHTML(html, {name: 'P', css, block: true, viewport: {min: 200, max: 1400, height: {min: 600, max: 600}}});
    if (report.status === 'unknown') continue;
    decided++;
    await page.setContent(`<!doctype html>${html.replace('<body>', `<style>${css}</style><body>`)}`);
    for (const width of [200, 290, 410, 640, 1000, 1400]) {
      await page.setViewportSize({width, height: 600});
      const {boxes, over} = await page.evaluate(() => ({boxes: [...document.querySelectorAll('.c')].map(c => { const r = c.getBoundingClientRect(); return [r.x, r.width]; }), over: document.documentElement.scrollWidth - innerWidth}));
      const at = `${list} / ${outer} / ${item} / ${edge} at ${width}px`;
      const reported = report.diagnostics.some(d => d.code.startsWith('E_LAYOUT') && d.range.min <= width && width < d.range.max);
      if (over > 0) { overflowing++; expect(reported, `${at} overflows by ${over}px`).toBe(true); }
      if (reported) continue;
      for (const [i, [x, w]] of boxes.entries()) {
        const size = report.sizes.find(s => s.box.endsWith(`.c${i}`) && s.rect && (s.range.min < width || (s.range.min === width && s.range.minInclusive !== false)) && (width < s.range.max || (width === s.range.max && s.range.maxInclusive !== false)));
        expect(size, `${at}: card ${i} has geometry`).toBeTruthy();
        compared++;
        expect(Math.abs(value(size.inlineSize, width) - w), `${at}: card ${i} width`).toBeLessThan(0.05);
        expect(Math.abs(value(size.rect.inlineStart, width) - x), `${at}: card ${i} left`).toBeLessThan(0.05);
      }
    }
  }
  expect(decided).toBeGreaterThan(120);
  expect(compared).toBeGreaterThan(1000);
  expect(overflowing).toBeGreaterThan(50);
});
