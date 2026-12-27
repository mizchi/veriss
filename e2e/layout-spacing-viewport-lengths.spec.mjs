// padding, gap and margin in viewport units and min() / max() / clamp() against the browser: every box's rectangle.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const n = v => String(v ?? 0).split('/').map(Number).reduce((a, b) => a / b);
const values = ['5vw', '10vh', 'clamp(24px, 5vw, 64px)', 'min(5vw, 40px)', 'calc(10vw - 60px)', 'max(24px, calc((100vw - 1320px) / 2))', 'calc(8px + clamp(4px, 2vw, 20px))', 'max(1rem, 3vw)', 'clamp(1em, 4vmin, 2em)', 'calc(100px + -4vmin)', 'min(-5px, 1vw)'];
const ab = '<div class="a"></div><div class="b"></div>', abc = `${ab}<div class="c"></div>`, nested = '<div class="a"><div class="b"></div></div>';
const places = {
  padding: ['.o{padding:$}.a{width:50%}'], 'content-box': ['.o{box-sizing:content-box;max-width:500px;padding:0 $}'], 'too narrow': ['.o{width:60px;padding:0 $}'],
  'fixed height': ['.o{padding:$;height:200px}.a{height:50%}'], 'min-height': ['.o{padding:$;min-height:150px}'], 'nested': ['.o{padding:0 $}.a{height:auto;padding:$}', nested],
  'margin through': ['.o{padding-top:$}.a{margin-top:20px}'], 'absolute': ['.o{position:relative;padding:$}.b{position:absolute;inset:0;height:auto}'],
  'grid': ['.o{display:grid;grid-template-columns:1fr 2fr;gap:$;padding:0 $}', abc], 'auto-fill': ['.o{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:$}', abc],
  'grid min-height': ['.o{display:grid;min-height:150px;padding:$;row-gap:$}'], 'grid rows': ['.o{display:grid;grid-template-rows:1fr 1fr;row-gap:$;height:300px}.a,.b{height:auto}'],
  'flex': ['.o{display:flex;gap:$;padding:0 $}.a,.b{flex:1}'], 'flex shrink': ['.o{display:flex;gap:$}.a,.b{width:400px}'], 'flex center': ['.o{display:flex;gap:$;justify-content:center}.a,.b{width:100px}'],
  'flex wrap': ['.o{display:flex;flex-wrap:wrap;gap:$}.a,.b,.c{width:150px}', abc], 'flex column': ['.o{display:flex;flex-direction:column;gap:$;height:300px}.a{flex:1}'],
  'margin inline': ['.a{margin-inline:$}'], 'margin flex': ['.o{display:flex}.a,.b{width:60px}.b{margin-left:$}'],
};
test('spacing that depends on the viewport is laid out as in the browser', async ({page}) => {
  test.setTimeout(180_000);
  let compared = 0;
  const undecided = [];
  for (const [place, [rules, content = ab]] of Object.entries(places)) for (const spacing of values) {
    const css = `*{box-sizing:border-box;margin:0}html{font-size:16px}.a,.b,.c{height:20px}${rules.replaceAll('$', spacing)}`, html = `<html lang="en"><body><div class="w"><div class="o">${content}</div></div></body></html>`;
    const report = analyzeHTML(html, {name: 'P', css, block: true, viewport: {min: 320, max: 1600, height: {min: 600, max: 600}}});
    let decided = 0;
    const unknown = report.diagnostics.filter(d => d.severity === 'unknown');
    await page.setContent(`<!doctype html>${html.replace('<body>', `<style>${css}</style><body>`)}`);
    for (const width of [320, 480, 700, 1000, 1280, 1500]) {
      const holds = range => !range || ((range.min < width || (range.min === width && range.minInclusive !== false)) && (width < range.max || (width === range.max && range.maxInclusive !== false)));
      if (unknown.some(d => holds(d.range))) continue;
      await page.setViewportSize({width, height: 600});
      const boxes = await page.evaluate(() => ['o', 'a', 'b', 'c'].flatMap(name => [...document.querySelectorAll(`.${name}`)].map(e => { const r = e.getBoundingClientRect(); return [name, [r.x, r.y, r.width, r.height]]; })));
      for (const [name, rect] of boxes) {
        const at = `${place} / ${spacing} at ${width}px: .${name}`, row = report.sizes.find(s => s.box.endsWith(`.${name}`) && holds(s.range));
        expect(row?.rect && row.blockSize, `${at} has a rectangle`).toBeTruthy();
        const mine = [row.rect.inlineStart, row.rect.blockStart, row.inlineSize, row.blockSize].map(e => n(e.coefficient) * width + n(e.constant) + n(e.heightCoefficient) * 600);
        expect(Math.max(...mine.map((v, i) => Math.abs(v - rect[i]))), `${at} is ${rect}, not ${mine}`).toBeLessThan(0.07);
        compared++;
      }
      decided++;
    }
    if (!decided) undecided.push(`${place} / ${spacing}`);
  }
  // A margin is decided only where it is constant. Where the padding is 0 the child's margin collapses through (not modeled).
  const varying = ['margin inline', 'margin flex'].flatMap(place => values.filter(v => v !== 'min(-5px, 1vw)').map(v => `${place} / ${v}`));
  expect(undecided, 'Unknown at every width').toEqual(['margin through / calc(10vw - 60px)', ...varying]);
  expect(compared).toBeGreaterThan(2500);
});
