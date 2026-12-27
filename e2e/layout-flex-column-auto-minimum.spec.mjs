// Column flex items with a zero, px, percentage or content basis against the browser: their heights where the column's
// height is declared, a minimum, stretched, or its content's.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b), value = (e, w) => n(e.coefficient) * w + n(e.constant) + n(e.heightCoefficient) * 600;
const columns = {auto: '', px: 'height:300px', short: 'height:60px;', min: 'min-height:300px', 'min vh': 'min-height:50vh', 'row stretched': '}.q{display:flex;height:300px', 'grid stretched': '}.q{display:grid;grid-template-rows:300px', 'in min column': 'flex:1}.q{display:flex;flex-direction:column;min-height:300px', 'in px column': 'flex:1}.q{display:flex;flex-direction:column;height:300px'};
const items = ['flex:1', 'flex:1 1 0px', 'flex:1 1 100px', 'flex:0 1 100px', 'flex:1 1 auto', 'flex:1;overflow:hidden', 'flex:1;min-height:0', 'flex:1 1 auto;overflow:hidden', 'flex:1 1 auto;min-height:60px', 'flex:1;padding:8px 0;margin:4px 0',
  'flex:1;overflow:hidden}.a .k{height:50%', 'flex:1 1 0px;overflow:hidden}.a .k{height:50%', 'flex:0 1 100px;overflow:hidden}.a .k{height:50%'];
// (The last content's height varies with the width.)
const contents = {'a f': ['height:40px', ''], 'a b': ['height:40px', 'height:90px'], 'a b ratio': ['height:40px', 'aspect-ratio:3']};
test('column flex items are as tall as in the browser', async ({page}) => {
  test.setTimeout(180_000);
  let compared = 0, decided = 0, held = 0;
  for (const [name, column] of Object.entries(columns)) for (const item of items) for (const [content, [a, b]] of Object.entries(contents)) {
    const css = `*{box-sizing:border-box}body{margin:0}.o{width:100%;display:flex;flex-direction:column;${column}}.a,.b{${item}}.k{${a}}.b .k{${b}}.f{height:30px;flex:none}`;
    const html = `<html lang="en"><body><div class="q"><div class="o"><div class="a"><div class="k"></div></div>${b ? '<div class="b"><div class="k"></div></div>' : '<div class="f"></div>'}</div></div></body></html>`;
    const report = analyzeHTML(html, {name: 'P', css, block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}}});
    if (report.status === 'unknown') continue;
    decided++;
    await page.setContent(`<!doctype html>${html.replace('<body>', `<style>${css}</style><body>`)}`);
    for (const width of [200, 330, 470, 800]) {
      await page.setViewportSize({width, height: 600});
      const heights = await page.evaluate(() => ['o', 'a', 'b', 'f'].flatMap(c => [...document.querySelectorAll(`.${c}`)].map(e => [c, e.getBoundingClientRect().height, e.firstElementChild?.getBoundingClientRect().height ?? 0])));
      for (const [c, height, inner] of heights) {
        const at = `${name} / ${item} / ${content} at ${width}px: .${c}`;
        const size = report.sizes.find(s => s.box.endsWith(`.${c}`) && s.blockSize && (s.range.min < width || (s.range.min === width && s.range.minInclusive !== false)) && (width < s.range.max || (width === s.range.max && s.range.maxInclusive !== false)));
        expect(size, `${at} has a height`).toBeTruthy();
        expect(Math.abs(value(size.blockSize, width) - height), `${at} is ${height}px, not ${value(size.blockSize, width)}px`).toBeLessThan(0.05);
        compared++; if (c === 'b' && inner === height) held++;
      }
    }
  }
  expect(decided).toBeGreaterThan(200);
  expect(compared).toBeGreaterThan(2500);
  expect(held).toBeGreaterThan(50);
});
