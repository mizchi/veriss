// A button (or input type=button/submit/reset) that is not a flex or grid container centres its content vertically in
// its content box when the content is shorter than the box (a declared height, min-height, a grid area or flex line
// that stretches it), and leaves it at the top when it overflows; its own align-content does nothing. A flex or grid
// button lays its children out as a div. Each case is analysed with the profile of the browser it runs in (chromium,
// firefox, webkit-<platform>), and every decided rectangle is compared with the browser's at several widths.
// WebKit on macOS draws a button that keeps its native look (no author background or border) at least 15px tall: the
// WebKit profiles leave it Unknown.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {uaProfiles} from '../packages/veriss/src/layout/ua-profile.mjs';

const platform = {darwin: 'macos', linux: 'linux'}[process.platform];
const uaOf = engine => uaProfiles[`${engine}-${platform}`] ? `${engine}-${platform}` : engine;
const widths = [300, 450, 600];
const reset = '*{margin:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font:16px/24px sans-serif}'
  + '.b{appearance:none;padding:0;border:0;font:inherit;background:#ccc;display:block}.c{display:block;height:20px}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}';
const one = '<button class="b"><span class="c"></span></button>';
const wrap = '<button class="b"><div class="w"><i></i><i></i><i></i></div></button>';
const cases = [
  ['declared height', '.b{height:40px}', one],
  ['min-height', '.b{min-height:40px}', one],
  ['two children', '.b{height:60px}', '<button class="b"><span class="c"></span><span class="c"></span></button>'],
  ['padding and border', '.b{height:40px;padding:4px 0 10px;border-top:3px solid}', one],
  ['nested block', '.b{height:40px}.d{display:block}', '<button class="b"><span class="d"><span class="c"></span></span></button>'],
  ['align-content end does nothing', '.b{height:40px;align-content:end}', one],
  ['inline-block in a grid area', '.b{display:inline-block}.s{display:grid;grid-template-columns:50px 1fr}.a{height:40px}', `<div class="s"><div class="a"></div>${one}</div>`],
  ['stretched by a grid area', '.s{display:grid;grid-template-columns:50px 1fr}.a{height:40px}', `<div class="s"><div class="a"></div>${one}</div>`],
  ['stretched by a flex line', '.s{display:flex}.a{height:40px;width:50px}.b{flex:1}', `<div class="s"><div class="a"></div>${one}</div>`],
  ['wrapping content, overflowing at narrow widths', '.b{height:10px}.s{display:grid;grid-template-columns:minmax(0,1fr) 200px}', `<div class="s">${wrap}<div></div></div>`, {'.b': {overflowBlock: 'visible'}}],
  ['grid button', '.b{height:40px;display:grid}', one],
  ['flex button', '.b{height:40px;display:flex}', one],
  ['grid button align-content end', '.b{height:40px;display:grid;align-content:end}', one],
];
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);

for (const [name, css, html, boxes] of cases) {
  test(`button content: ${name}`, async ({page}, testInfo) => {
    const ua = uaOf(testInfo.project.name), sheet = reset + css;
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: sheet, viewport: {min: widths[0], max: widths.at(-1), height: {min: 600, max: 600}}, ua, ...(boxes ? {boxes} : {})});
    expect(report.status, `${ua}: ${JSON.stringify(report.diagnostics.filter(d => d.severity !== 'warning').map(d => d.message))}`).not.toBe('unknown');
    let compared = 0;
    for (const width of widths) {
      await page.setViewportSize({width, height: 600});
      await page.setContent(`<!doctype html><html lang="en"><head><style>${sheet}</style></head><body>${html}</body></html>`);
      for (const row of report.sizes.filter(s => s.rect && holds(s.range, width) && s.path.split('/').slice(2).every(seg => /^\d+$/.test(seg)) && s.path.split('/').length > 2)) {
        const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, row.path.split('/').slice(2).map(Number));
        const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
        model.forEach((v, i) => expect(Math.abs(v - browser[i]), `${ua} @${width} ${row.box} [x, y, w, h][${i}]: model ${v}, browser ${browser[i]}`).toBeLessThanOrEqual(1 / 64 + 1e-6));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(widths.length);
  });
}

test('a button with its native look: WebKit draws it at least 15px tall (macOS), and the WebKit profiles are Unknown', async ({page}, testInfo) => {
  const engine = testInfo.project.name;
  const sheet = '*{margin:0;padding:0;box-sizing:border-box}body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid;grid-template-columns:100px 1fr;align-items:start}.w{display:block;height:4px}';
  const html = (style, display) => `<div class="s"><div></div><button class="x" style="display:${display};${style}"><span class="w"></span></button></div>`;
  for (const display of ['block', 'flex', 'grid']) for (const [style, native] of [['', true], ['height:10px', true], ['background:#fff', false], ['border-color:#000', false], ['appearance:none', false]]) {
    await page.setContent(`<!doctype html><html lang="en"><head><style>${sheet}</style></head><body>${html(style, display)}</body></html>`);
    const height = await page.evaluate(() => document.querySelector('.x').getBoundingClientRect().height);
    const expected = style === 'height:10px' ? 10 : 8;
    if (engine === 'webkit' && platform === 'macos' && native) expect(height, `${display} ${style}`).toBe(15);
    else if (engine !== 'webkit') expect(height, `${display} ${style}`).toBe(expected);
    else if (!native) expect(height, `${display} ${style}`).toBe(expected);
    if (engine === 'webkit' && native) for (const ua of ['webkit', 'webkit-macos', 'webkit-linux']) {
      const report = analyzeHTML(`<html lang="en"><body>${html(style, display)}</body></html>`, {name: 'P', css: sheet, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, ua});
      expect(report.status, `${ua} ${display} ${style}`).toBe('unknown');
    }
  }
});
