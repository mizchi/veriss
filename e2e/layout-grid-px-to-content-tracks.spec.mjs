// minmax(px, max-content | auto | min-content) columns against the browser: where each item and the column after it sit.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const tracks = ['minmax(50px, max-content)', 'minmax(0, max-content)', 'minmax(150px, max-content)', 'minmax(50px, auto)', 'minmax(50px, min-content)', 'minmax(3em, max-content)'];
const templates = ['$ minmax(0, 1fr)', '1fr $', '$ 250px', '$ $', '$ auto', '$ fit-content(90px)', '$ minmax(20px, 80px)', '$'];
const items = ['.a{width:120px}', '.a{width:120px;margin:0 9px}', '.a{width:300px;max-width:130px}', '.a{padding:0 12px}.a .k{width:110px}', '.a{width:30px}'];
const containers = ['', 'column-gap:12px', 'justify-content:start'];
test('px-to-content columns are as wide as in the browser', async ({page}) => {
  test.setTimeout(120_000);
  const html = '<html lang="en"><body><div class="o"><div class="a"><div class="k"></div></div><div class="b"></div><div class="c"></div></div></body></html>';
  const cases = tracks.flatMap(track => templates.flatMap(template => items.flatMap(item => containers.map(container => {
    const css = `*{box-sizing:border-box;margin:0}.o{display:grid;font-size:20px;grid-template-columns:${template.replaceAll('$', track)};${container}}.a,.b,.c{height:20px}.k{height:10px}.b{width:70px}${item}`;
    const report = analyzeHTML(html, {name: 'P', css, block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}});
    expect(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message), css).toEqual([]);
    return {css, report, name: `${track} in ${template} / ${item} / ${container}`};
  }))));
  let compared = 0;
  await page.setContent(`<!doctype html>${html.replace('<body>', '<style></style><body>')}`);
  for (const width of [200, 330, 800]) {
    await page.setViewportSize({width, height: 600});
    const measured = await page.evaluate(list => list.map(css => { document.querySelector('style').textContent = css; return ['a', 'b', 'c'].map(name => { const r = document.querySelector(`.${name}`).getBoundingClientRect(); return [name, [r.x, r.y, r.width]]; }); }), cases.map(c => c.css));
    for (const [i, {report, name: at}] of cases.entries()) for (const [name, rect] of measured[i]) {
      const row = report.sizes.find(({box, range: r}) => box.endsWith(`.${name}`) && (r.min < width || (r.min === width && r.minInclusive !== false)) && (width < r.max || (width === r.max && r.maxInclusive !== false)));
      const mine = [row.rect.inlineStart, row.rect.blockStart, row.inlineSize].map(e => n(e.coefficient) * width + n(e.constant));
      expect(Math.max(...mine.map((v, i) => Math.abs(v - rect[i]))), `${at} at ${width}px: .${name} is ${rect}, not ${mine}`).toBeLessThan(0.07);
      compared++;
    }
  }
  expect(compared).toBe(tracks.length * templates.length * items.length * containers.length * 9);
});

// The items count in the column the layout places them in: in order-modified order, the children of display: contents in
// its place.
test('columns sized from their items follow order and display: contents', async ({page}) => {
  const [a, b, c] = ['a', 'b', 'c'].map(k => `<div class="${k}"></div>`);
  const orders = [['.a{order:1}', a + b + c], ['.b{order:-1}', a + b + c], ['@media(min-width:400px){.a{order:1}}', a + b + c], ['', `<div class="z"></div>${a}${b}${c}`],
    ['.c{width:200px}', `${a}<div class="z">${b}${c}</div>`], ['.z{order:3}.b{order:-1}', `<div class="z">${a}${b}</div>${c}`]];
  for (const column of [...tracks, 'auto', 'max-content', 'min-content', 'fit-content(200px)', '1fr']) for (const [extra, body] of orders) {
    const css = `*{box-sizing:border-box;margin:0}.o{display:grid;font-size:20px;grid-template-columns:${column} minmax(0, 1fr)}.z{display:contents}.a,.b,.c{height:20px}.a{width:120px}.b{width:30px}.c{width:70px}${extra}`;
    const report = analyzeHTML(`<html lang="en"><body><div class="o">${body}</div></body></html>`, {name: 'P', css, block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}});
    await page.setContent(`<!doctype html><style>${css}</style><div class="o">${body}</div>`);
    for (const width of [330, 800]) {
      await page.setViewportSize({width, height: 600});
      for (const name of ['a', 'b', 'c']) {
        const rect = await page.evaluate(k => { const r = document.querySelector(`.${k}`).getBoundingClientRect(); return [r.x, r.y, r.width]; }, name);
        const row = report.sizes.find(({box, range: r}) => box.endsWith(`.${name}`) && r.min <= width && width <= r.max);
        expect(row, `${column} / ${extra} / ${body} at ${width}px: .${name}, ${report.status} ${report.diagnostics.map(d => d.message).join('; ')}`).toBeDefined();
        const mine = [row.rect.inlineStart, row.rect.blockStart, row.inlineSize].map(e => n(e.coefficient) * width + n(e.constant));
        expect(Math.max(...mine.map((v, i) => Math.abs(v - rect[i]))), `${column} / ${extra} / ${body} at ${width}px: .${name} is ${rect}, not ${mine}`).toBeLessThan(0.07);
      }
    }
  }
});
