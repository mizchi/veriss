// #49 (first step): a cover clipped with clip-path: inset() covers only the inset rectangle. In each browser, for each
// clip, a grid of points over the button tells whether the layer takes any click there (elementFromPoint), and the
// analysis reports the button occluded exactly then (and is otherwise decided, with nothing Unknown). The unclipped
// layer covers the button, which keeps the comparison from being vacuous.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const css = layer => `*{box-sizing:border-box;margin:0}html,body,.page{${g}}.page{background:#fff;color:#000}.card{${g};position:relative;grid-auto-rows:40px}`
  + '.b{appearance:none;display:block;padding:0;border:0;min-width:0;min-height:0;height:40px;background:#246}.gap{display:block}'
  + `.layer{position:absolute;inset:0;background:#fff}${layer}`;
const html = '<main class="page"><div class="card"><button class="b" aria-label="Save"></button><div class="gap"></div><div class="layer"></div></div></main>';

test('a cover clipped by inset() takes clicks only inside the inset rectangle, as the analysis reports', async ({page}) => {
  await page.setViewportSize({width: 400, height: 300});
  const clips = ['none', 'inset(40px 0 0 0)', 'inset(50% 0 0 0)', 'inset(39px 0 0 0)', 'inset(0 0 40px 0)', 'inset(0 0 0 60%)', 'inset(10px 30px)',
    'inset(41px 10% 0 5px) border-box', 'inset(0 50% 0 50%)', 'inset(20px 0 20px 0)', 'inset(25% 0 50% 0)', 'inset(0 0 0 100%)'];
  let covered = 0;
  for (const clip of clips) {
    const layer = clip === 'none' ? '' : `.layer{clip-path:${clip}}`;
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css(layer)}</style></head><body>${html}</body></html>`);
    const hit = await page.evaluate(() => {
      // (Every 6px and 3px, and the half pixel at each far edge, where a 1px strip is left.)
      for (const x of [...Array.from({length: 67}, (_, i) => 0.5 + i * 6), 399.5]) for (const y of [...Array.from({length: 13}, (_, i) => 0.5 + i * 3), 39.5]) if (document.elementFromPoint(x, y)?.className === 'layer') return true;
      return false;
    });
    const r = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: css(layer), accessibility: true, viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});
    const occluded = r.diagnostics.some(d => d.code === 'E_A11Y_OCCLUDED' && d.box === '.b');
    expect(occluded, `${clip}: the layer takes a click on the button: ${hit}`).toBe(hit);
    if (!hit) expect(r.status, `${clip}: ${r.diagnostics.map(d => d.code).join(', ')}`).toBe('verified');
    covered += hit;
  }
  expect(covered).toBeGreaterThan(2);
});
