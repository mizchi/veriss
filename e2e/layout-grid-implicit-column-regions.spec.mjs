// The implicit column of a grid with no grid-template-columns, where media queries change its items, against the browser.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const grids = ['', 'justify-content:start', 'justify-content:center;width:300px', 'justify-items:start', 'padding:0 10px;gap:6px', 'width:max-content', 'min-height:90px', 'width:100px', 'container-type:inline-size'];
const media = ['.a{width:90px}', '.a{width:90px;padding:0 5px}', '.a{display:none}', '.b{width:auto;padding:0 40px}', '.a{order:1}', '.a{width:auto}.k{width:70px}', '.o{grid-template-columns:auto auto}', '.o{padding:0 3px}.a{margin:0 7px}', '.a{max-width:15px}'];
const wraps = [body => body, body => `<div class="w">${body}</div>`, body => `<div class="f">${body}<div class="s"></div></div>`];
test('the implicit column follows the items in each part of the range', async ({page}) => {
  const cases = grids.flatMap(grid => media.flatMap(rule => wraps.map(wrap => {
    const css = `*{margin:0;box-sizing:border-box}.o{display:grid;${grid}}.a{width:20px;height:20px}.k{width:15px;height:5px}.b{width:30px;height:10px}.c{height:10px}.w{display:grid}.f{display:flex}.s{width:9px;height:9px}@media(min-width:460px){${rule}}@media(min-width:700px){.b{width:50px}}`;
    const body = wrap('<div class="o"><div class="a"><div class="k"></div></div><div class="b"></div><div class="c"></div></div>');
    return {css, body, report: analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}})};
  })));
  let compared = 0, decided = 0;
  for (const {report} of cases) if (report.status !== 'unknown') decided++;
  await page.setContent('<!doctype html><body></body>');
  for (const width of [200, 459, 460, 699, 800]) {
    await page.setViewportSize({width, height: 600});
    const measured = await page.evaluate(list => list.map(({css, body}) => { document.body.innerHTML = `<style>${css}</style>${body}`; return ['a', 'b', 'c'].map(k => { const e = document.querySelector(`.${k}`), r = e.getBoundingClientRect(); return [k, e.getClientRects().length ? [r.x, r.y, r.width] : null]; }); }), cases.map(({css, body}) => ({css, body})));
    for (const [i, {css, body, report}] of cases.entries()) if (report.status !== 'unknown') for (const [name, rect] of measured[i]) {
      const row = report.sizes.find(({box, range: r}) => box.endsWith(`.${name}`) && (r.min < width || (r.min === width && r.minInclusive !== false)) && (width < r.max || (width === r.max && r.maxInclusive !== false)));
      if (!rect) { expect(row, `${css} at ${width}px: .${name} is hidden`).toBeUndefined(); continue; }
      const mine = [row?.rect.inlineStart, row?.rect.blockStart, row?.inlineSize].map(e => n(e?.coefficient ?? NaN) * width + n(e?.constant));
      expect(Math.max(...mine.map((v, k) => Math.abs(v - rect[k]))), `${css} ${body} at ${width}px: .${name} is ${rect}, not ${mine} (${report.status})`).toBeLessThan(0.07);
      compared++;
    }
  }
  // (The others are Unknown for another reason: a content-sized box around the grid whose items change.)
  expect(decided).toBeGreaterThanOrEqual(141);
  expect(compared).toBeGreaterThanOrEqual(2067);
});
