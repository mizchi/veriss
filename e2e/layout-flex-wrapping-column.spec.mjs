// flex-direction: column with flex-wrap: wrap against the browser: one line where no height can break it, and its
// min-content width in a 1fr column. What is Unknown is not compared.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const outer = ['', '.o{display:grid;grid-template-columns:1fr}', '.o{display:grid;grid-template-columns:1fr;width:30px}', '.o{display:grid;grid-template-columns:260px 1fr}', '.o{display:grid;grid-template-columns:1fr;grid-template-rows:50px}',
  '.o{display:grid;grid-template-columns:min-content}', '.o{display:grid;grid-template-columns:max-content}', '.o{display:flex;flex-direction:column}', '.o{display:flex}', '.o{display:flex;height:50px}', '.o{height:50px}', '.o{height:50px;display:flex;flex-direction:column}',
  '.o{height:50px;position:relative}.f{position:absolute;inset:0}', '.o{display:grid;height:50px}'];
const own = ['', 'gap:5px', 'height:50px', 'max-height:50px', 'min-height:50px', 'min-height:200px', 'height:100%', 'max-height:50%', 'align-items:flex-start', 'align-content:center', 'align-content:flex-end', 'align-content:stretch;align-items:center', 'padding:3px 7px;border:1px solid', 'flex-direction:column-reverse', 'flex-wrap:wrap-reverse'];
const kids = ['', '.a{width:auto}.b{flex:1}', '.a{flex:0 0 40px;margin:3px}'];
test('a wrapping column is laid out as in the browser', async ({page}) => {
  const body = '<div class="o"><div class="f"><div class="a"></div><div class="b"></div><div class="c"></div></div></div>';
  // (An auto row of a grid with a height is taken too tall for any item with a min-height, wrapping or not: another matter.)
  const elsewhere = (o, f) => o === '.o{display:grid;height:50px}' && f === 'min-height:50px';
  const cases = outer.flatMap(o => own.filter(f => !elsewhere(o, f)).flatMap(f => kids.map(k => {
    const css = `*{margin:0;box-sizing:border-box}.a{width:40px;height:20px}.b{width:70px;height:20px}.c{height:20px}.f{display:flex;flex-direction:column;flex-wrap:wrap;${f}}${o}${k}`;
    return {css, report: analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}})};
  })));
  let compared = 0;
  await page.setContent('<!doctype html><body></body>');
  for (const width of [200, 800]) {
    await page.setViewportSize({width, height: 600});
    const measured = await page.evaluate(([list, body]) => list.map(css => { document.body.innerHTML = `<style>${css}</style>${body}`; return ['f', 'a', 'b', 'c'].map(k => { const r = document.querySelector(`.${k}`).getBoundingClientRect(); return [k, [r.x, r.y, r.width, r.height]]; }); }), [cases.map(c => c.css), body]);
    for (const [i, {css, report}] of cases.entries()) if (report.status !== 'unknown') for (const [name, rect] of measured[i]) {
      const row = report.sizes.find(({box, range: r}) => box.endsWith(`.${name}`) && r.min <= width && width <= r.max);
      const mine = [row?.rect.inlineStart, row?.rect.blockStart, row?.inlineSize, row?.blockSize].map(e => n(e?.coefficient ?? NaN) * width + n(e?.constant));
      expect(Math.max(...mine.map((v, k) => Math.abs(v - rect[k]))), `${css} at ${width}px: .${name} is ${rect}, not ${mine} (${report.status})`).toBeLessThan(0.07);
      compared++;
    }
  }
  // (Not vacuous: the other pages are Unknown.)
  expect(compared).toBeGreaterThanOrEqual(1000);
});
