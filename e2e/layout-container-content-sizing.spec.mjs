// Columns and items sized from their content where the grid or flex box is itself the query container, against the browser.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const a = '<div class="a"><div class="k"></div></div>', b = '<div class="b"></div>', one = `<div class="o">${a}${b}</div>`, two = `<div class="w">${one}</div>`;
const layouts = [
  ['.o{TYPE;display:grid;grid-template-columns:auto minmax(0,1fr)}', one], ['.o{TYPE;display:grid;grid-template-columns:minmax(10px,max-content) 1fr;padding:0 20px;border:1px solid}', one],
  ['.o{TYPE;display:grid;grid-template-columns:1fr 1fr}', one], ['.o{TYPE;display:grid}', one], ['.o{TYPE;display:grid;grid-template-columns:auto 1fr;min-height:90px}', one],
  ['.o{TYPE;display:grid;grid-template-columns:auto 1fr;width:60vw;max-width:400px}', one], ['.o{TYPE;height:80px;display:grid;grid-template-columns:auto 1fr}', one],
  ['.w{TYPE}.o{display:grid;grid-template-columns:auto minmax(0,1fr)}', two], ['.w{TYPE}.o{container-type:inline-size;width:250px;display:grid;grid-template-columns:auto minmax(0,1fr)}', two],
  ['.w{TYPE;width:250px}.o{TYPE;width:600px;display:grid;grid-template-columns:auto minmax(0,1fr)}', two],
  ['.o{TYPE;display:flex}.a{width:auto!important}', one], ['.o{TYPE;display:flex;flex-direction:column;align-items:flex-start}.a{width:auto!important}', one], ['.o{TYPE}', one],
];
const rules = ['.a{width:90px}.k{width:70px}', '.a{width:90px;padding:0 5px}', '.a{display:none}'];
test('content-sized columns and items follow container queries as in the browser', async ({page}) => {
  test.setTimeout(120_000);
  const cases = layouts.flatMap(([layout, body]) => ['container-type:inline-size', 'container:main / inline-size'].flatMap((type, named) => ['min-width:300px', 'max-width:500px', 'min-width:2000px'].flatMap(query => rules.map(rule => {
    const css = `*{margin:0;box-sizing:border-box}.a{width:20px;height:20px}.k{width:15px;height:10px}.b{width:30px;height:20px}${layout.replaceAll('TYPE', type)}@container ${named ? 'main ' : ''}(${query}){${rule}}`;
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}});
    expect(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message), css).toEqual([]);
    return {css, body, report};
  }))));
  let compared = 0;
  await page.setContent('<!doctype html><body></body>');
  for (const width of [200, 320, 460, 800]) {
    await page.setViewportSize({width, height: 600});
    const measured = await page.evaluate(list => list.map(({css, body}) => { document.body.innerHTML = `<style>${css}</style>${body}`; return ['a', 'b'].map(k => { const e = document.querySelector(`.${k}`), r = e.getBoundingClientRect(); return [k, e.getClientRects().length ? [r.x, r.y, r.width] : null]; }); }), cases.map(({css, body}) => ({css, body})));
    for (const [i, {css, report}] of cases.entries()) for (const [name, rect] of measured[i]) {
      const row = report.sizes.find(({box, range: r}) => box.endsWith(`.${name}`) && (r.min < width || (r.min === width && r.minInclusive !== false)) && (width < r.max || (width === r.max && r.maxInclusive !== false)));
      compared++;
      if (!rect) { expect(row, `${css} at ${width}px: .${name} is hidden`).toBeUndefined(); continue; }
      const mine = [row.rect.inlineStart, row.rect.blockStart, row.inlineSize].map(e => n(e.coefficient) * width + n(e.constant));
      expect(Math.max(...mine.map((v, k) => Math.abs(v - rect[k]))), `${css} at ${width}px: .${name} is ${rect}, not ${mine}`).toBeLessThan(0.07);
    }
  }
  expect(compared).toBe(layouts.length * 2 * 3 * rules.length * 8);
});
