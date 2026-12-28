// Auto rows of a grid with a height whose items have a min-height, against the browser: the rows grow from the minimums
// into the free space, up to the content.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const grids = ['height:50px', 'height:100px', 'height:200px', 'height:20vw', 'height:90px;gap:5px', 'height:70px;align-content:start', 'height:70px;align-items:start', 'height:90px;grid-template-rows:auto 1fr', 'height:90px;grid-template-rows:auto 1fr auto',
  'height:90px;grid-template-rows:auto 25px', 'height:80px;grid-template-columns:1fr 1fr', 'height:90px;padding:6px 0;border:1px solid', '', 'min-height:50px', 'position:absolute;left:0;right:0;top:0;height:70px'];
const items = ['', '.f{min-height:50px}', '.f{min-height:0}', '.f{min-height:30px;padding:4px 0;margin:3px 0}', '.f{min-height:30px;box-sizing:content-box;padding:4px 0}', '.f{min-height:80px}', '.f{min-height:30px;align-self:start}', '.f{min-height:30px;height:60px}',
  '.f{min-height:30px;display:flex;flex-direction:column}', '.f{min-height:10px}.g{min-height:20px}', '.f,.g,.z{min-height:0}', '.f{min-height:2px;padding:5px 0}.g{min-height:25px}'];
test('auto rows grow from the min-heights as in the browser', async ({page}) => {
  const body = '<div class="o"><div class="f"><div class="k"></div><div class="k"></div><div class="k"></div></div><div class="g"><div class="k"></div><div class="h"></div></div><div class="z"></div></div>';
  const cases = grids.flatMap(grid => items.map(item => {
    const css = `*{margin:0;box-sizing:border-box}.k{height:20px}.h{height:8px}.z{height:15px}.o{display:grid;${grid}}${item}`;
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}});
    expect(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message), css).toEqual([]);
    return {css, report};
  }));
  let compared = 0;
  await page.setContent('<!doctype html><body></body>');
  for (const width of [200, 330, 470, 800]) {
    await page.setViewportSize({width, height: 600});
    const measured = await page.evaluate(([list, body]) => list.map(css => { document.body.innerHTML = `<style>${css}</style>${body}`; return ['o', 'f', 'g', 'z'].map(k => { const r = document.querySelector(`.${k}`).getBoundingClientRect(); return [k, [r.y, r.height]]; }); }), [cases.map(c => c.css), body]);
    for (const [i, {css, report}] of cases.entries()) for (const [name, rect] of measured[i]) {
      const row = report.sizes.find(({box, range: r}) => box.endsWith(`.${name}`) && (r.min < width || (r.min === width && r.minInclusive !== false)) && (width < r.max || (width === r.max && r.maxInclusive !== false)));
      const mine = [row?.rect.blockStart, row?.blockSize].map(e => n(e?.coefficient ?? NaN) * width + n(e?.constant));
      expect(Math.max(...mine.map((v, k) => Math.abs(v - rect[k]))), `${css} at ${width}px: .${name} is ${rect}, not ${mine} (${report.status})`).toBeLessThan(0.07);
      compared++;
    }
  }
  expect(compared).toBe(grids.length * items.length * 16);
});
