// Grid tracks in rem and em, and min(100%, L): every card is where the browser puts it, and a grid the analysis passes
// does not overflow.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const value = (e, w) => { const n = v => String(v).split('/').reduce((a, b) => a / b); return n(e.coefficient) * w + Number(n(e.constant)); };
const lists = ['repeat(auto-fill,minmax(16rem,1fr))', 'repeat(auto-fit,minmax(11.5rem,1fr))', 'repeat(auto-fill,minmax(min(100%,21rem),1fr))', 'repeat(auto-fit,minmax(min(100%,10em),1fr))',
  'repeat(auto-fill,minmax(min(100%,300px),1fr))', 'minmax(10rem,2fr) minmax(8em,1fr)', '9rem minmax(0,1fr)', 'repeat(2,6em) minmax(0,1fr)', 'minmax(min(100%,.5rem),1fr) minmax(0,1fr)', 'minmax(min(100%,40rem),1fr)', 'minmax(0,12rem) minmax(0,1fr)'];
for (const root of [16, 20]) test(`font-relative tracks, root ${root}px`, async ({page}) => {
  test.setTimeout(120_000);
  let compared = 0, violated = 0;
  for (const list of lists) for (const [gap, padding] of [[0, 0], [16, 10]]) for (const cards of [1, 5]) {
    const css = `html{font-size:${root}px}body{margin:0}.g{display:grid;font-size:15px;box-sizing:border-box;padding:0 ${padding}px;gap:${gap}px;grid-template-columns:${list}}.c{min-width:0;height:9px}`;
    const html = `<html lang="en"><body><div class="g">${Array.from({length: cards}, (_, i) => `<div class="c c${i}"></div>`).join('')}</div></body></html>`;
    const report = analyzeHTML(html, {name: 'P', css, block: true, viewport: {min: 200, max: 1400, height: {min: 600, max: 600}}});
    expect(report.status, `${list}: ${report.diagnostics[0]?.message}`).not.toBe('unknown');
    for (const width of [200, 333, 480, 701, 1000, 1400]) {
      await page.setViewportSize({width, height: 600});
      await page.setContent(`<!doctype html>${html.replace('<body>', `<style>${css}</style><body>`)}`);
      const {boxes, over} = await page.evaluate(() => ({boxes: [...document.querySelectorAll('.c')].map(c => { const r = c.getBoundingClientRect(); return [r.x, r.width]; }), over: document.documentElement.scrollWidth - innerWidth}));
      const wrong = report.diagnostics.some(d => d.code === 'E_LAYOUT_TRACKS' && d.range.min <= width && width < d.range.max);
      if (report.status === 'verified') expect(over, `${list} at ${width}px`).toBeLessThanOrEqual(0);
      if (wrong) { violated++; continue; }
      for (const [i, [x, w]] of boxes.entries()) {
        const size = report.sizes.find(s => s.box.endsWith(`.c${i}`) && s.rect && s.range.min <= width && width <= s.range.max);
        if (!size) continue;
        compared++;
        expect(Math.abs(value(size.inlineSize, width) - w), `${list} card ${i} width at ${width}px`).toBeLessThan(0.05);
        expect(Math.abs(value(size.rect.inlineStart, width) - x), `${list} card ${i} left at ${width}px`).toBeLessThan(0.05);
      }
    }
  }
  expect(compared).toBeGreaterThan(300);
  expect(violated).toBeGreaterThan(0);
});
