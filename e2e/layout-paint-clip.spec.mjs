// clip-path and clip only paint and hit-test: the box and its descendants keep the geometry they have without them,
// a point the clip removes hit-tests the box below, and clip: rect(auto, auto, auto, auto) clips nothing. The verifier
// lays such a box out as without the clip (packages/veriss/test/paint-only-clip.test.mjs) and leaves what the clip
// covers Unknown (U_A11Y_CLIPPED).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const html = '<main class="page"><div class="card"><button class="under" aria-label="Under"></button><div class="layer"><div class="inner"></div></div></div></main>';
const css = layer => `*{box-sizing:border-box;margin:0}html,body,.page{display:grid;grid-template-columns:minmax(0,1fr)}.page{background:#fff}.card{display:grid;grid-template-columns:minmax(0,1fr);position:relative;grid-auto-rows:80px}.under{appearance:none;display:block;padding:0;border:0;min-width:0;min-height:0;height:80px;background:#246}.layer{position:absolute;inset:0;background:#eee}.inner{height:30px;width:50%;background:#c00}${layer}`;
const clips = [
  ['clip-path: polygon(two strips)', '.layer{clip-path:polygon(0 0, 0 100%, 25% 100%, 25% 0, 75% 0, 75% 100%, 100% 100%, 100% 0)}', [0.5, 0.5]],
  ['clip-path: polygon(calc, vw)', '.layer{clip-path:polygon(0 0, calc((100vw - 200px) / 2) 0, calc((100vw - 200px) / 2) 100%, 0 100%)}', [0.5, 0.5]],
  ['clip-path: inset()', '.layer{clip-path:inset(10px 40% 10px 10px)}', [0.8, 0.5]],
  ['clip-path: circle()', '.layer{clip-path:circle(10px at 0 0)}', [0.5, 0.5]],
  ['clip: rect()', '.layer{clip:rect(0, 20px, 80px, 0)}', [0.5, 0.5]],
];
const rects = page => page.evaluate(() => Object.fromEntries(['.layer', '.inner', '.under'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [s, [r.x, r.y, r.width, r.height]]; })));
const report = (layer, width) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: css(layer), viewport: {min: width, max: width, height: {min: 600, max: 600}}, accessibility: true});
const n = t => { const [a, b = '1'] = String(t ?? '0').split('/'); return Number(a) / Number(b); };
const value = (x, width) => n(x.constant) + width * n(x.coefficient);

for (const [name, layer, [fx, fy]] of clips) test(`${name}: the geometry is the unclipped one, and a clipped-away point hits the box below`, async ({page}) => {
  for (const width of [360, 800]) {
    await page.setViewportSize({width, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css('')}</style></head><body>${html}</body></html>`);
    const plain = await rects(page);
    expect(await page.evaluate(([fx, fy]) => document.elementFromPoint(innerWidth * fx, 80 * fy)?.className, [fx, fy])).not.toBe('under');
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css(layer)}</style></head><body>${html}</body></html>`);
    expect(await rects(page)).toEqual(plain);
    // The clip removes that point: the browser hit-tests the button under the layer there.
    expect(await page.evaluate(([fx, fy]) => document.elementFromPoint(innerWidth * fx, 80 * fy)?.className, [fx, fy])).toBe('under');
    // The verifier: the same rectangles as unclipped, and the cover Unknown (not an error) instead of E_A11Y_OCCLUDED.
    const r = report(layer, width);
    for (const box of ['.layer', '.inner', '.under']) {
      const s = r.sizes.find(s => s.box === box);
      expect([value(s.rect.inlineStart, width), value(s.rect.blockStart, width), value(s.inlineSize, width), value(s.blockSize, width)], `${box} at ${width}`).toEqual(plain[box]);
    }
    expect(r.diagnostics.filter(d => d.code === 'E_A11Y_OCCLUDED')).toEqual([]);
    expect(r.diagnostics.some(d => d.code === 'U_A11Y_CLIPPED' && d.box === '.under')).toBe(true);
    expect(report('', width).diagnostics.some(d => d.code === 'E_A11Y_OCCLUDED' && d.box === '.under')).toBe(true);
  }
});

test('clip: rect(auto, auto, auto, auto) clips nothing: the layer still takes the pointer everywhere, as the verifier says', async ({page}) => {
  for (const layer of ['.layer{clip:rect(auto, auto, auto, auto)}', '.layer{clip:rect(auto auto auto auto)}']) {
    await page.setViewportSize({width: 400, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css(layer)}</style></head><body>${html}</body></html>`);
    for (const [x, y] of [[2, 2], [200, 40], [398, 78]]) expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.className, [x, y])).not.toBe('under');
    const r = report(layer, 400);
    expect(r.diagnostics.filter(d => d.severity === 'unknown')).toEqual([]);
    expect(r.diagnostics.some(d => d.code === 'E_A11Y_OCCLUDED' && d.box === '.under')).toBe(true);
  }
});

test('clip-path makes a stacking context: a z-index inside does not escape it', async ({page}) => {
  const doc = extra => `<!doctype html><html lang="en"><head><style>*{margin:0}.card{position:relative;height:60px}.layer{position:absolute;inset:0}.t{position:relative;z-index:5;display:block;width:60px;height:30px}.top{position:absolute;z-index:1;inset:0}${extra}</style></head><body><div class="card"><div class="layer"><a class="t" href="/x"></a></div><div class="top"></div></div></body></html>`;
  await page.setContent(doc(''));
  expect(await page.evaluate(() => document.elementFromPoint(10, 10)?.className)).toBe('t');
  await page.setContent(doc('.layer{clip-path:inset(0 0 1px 0)}'));
  expect(await page.evaluate(() => document.elementFromPoint(10, 10)?.className)).toBe('top');
});
