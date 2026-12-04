// click-shadowed (#47): a close control seen through a see-through overlay of its own ad that takes the tap. In each
// browser, for each overlay: the tap at the control's centre lands on the overlay (elementFromPoint), and the control is
// seen through it (the screenshot pixel at its centre differs from the overlay over the ad's background). The analysis
// reports E_A11Y_CLICK_SHADOWED exactly where both hold, E_A11Y_OCCLUDED where only the tap does, and nothing where the
// tap reaches the control.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const css = (overlay, x) => 'html{color:#000;background:#fff}body{margin:0}main{display:block}.ad{display:block;position:relative;width:300px;height:200px;background:#ccc}'
  + `.x{position:absolute;top:0;right:0;width:24px;height:24px;background:#fff;z-index:1;appearance:none;border:0;padding:0;${x}}`
  + `.ov{position:absolute;inset:0;z-index:2;${overlay}}`;

test('a control seen through an overlay that takes the tap is click-shadowed, as the browsers show', async ({page}) => {
  await page.setViewportSize({width: 400, height: 300});
  const cases = [
    ['background:rgba(0,0,0,.8)', 'cursor:pointer', 'div'], ['background:rgba(0,0,0,.5)', '', 'button'], ['background:#000;opacity:.6', 'cursor:pointer', 'div'],
    ['background:#000', 'cursor:pointer', 'div'], ['background:rgba(0,0,0,.95)', '', 'button'],
    ['background:rgba(0,0,0,.8);pointer-events:none', 'cursor:pointer', 'div'], ['background:rgba(0,0,0,.8);z-index:0', '', 'button'],
  ];
  const seen = {shadowed: 0, occluded: 0, none: 0};
  for (const [overlay, x, tag] of cases) {
    const close = tag === 'button' ? '<button class="x" aria-label="Close"></button>' : '<div class="x"></div>';
    const html = `<main><div class="ad">${close}<div class="ov"></div></div></main>`;
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css(overlay, x)}</style></head><body>${html}</body></html>`);
    const tapped = await page.evaluate(() => document.elementFromPoint(288, 12)?.className);
    // The pixel at the control's centre and at the ad's background (both under the overlay where it paints).
    const pixels = await page.evaluate(async data => {
      const i = new Image(); i.src = `data:image/png;base64,${data}`; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      return [[288, 12], [150, 100]].map(([px, py]) => Array.from(g.getImageData(px, py, 1, 1).data.slice(0, 3)));
    }, (await page.screenshot({clip: {x: 0, y: 0, width: 300, height: 200}})).toString('base64'));
    const shows = pixels[0].some((v, k) => Math.abs(v - pixels[1][k]) > 4);
    const r = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: css(overlay, x), accessibility: true, viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});
    const codes = new Set(r.diagnostics.filter(d => d.box === '.x').map(d => d.code));
    const want = tapped === 'ov' ? (shows ? 'E_A11Y_CLICK_SHADOWED' : 'E_A11Y_OCCLUDED') : null;
    const got = codes.has('E_A11Y_CLICK_SHADOWED') ? 'E_A11Y_CLICK_SHADOWED' : codes.has('E_A11Y_OCCLUDED') ? 'E_A11Y_OCCLUDED' : null;
    expect(got, `${overlay} over a ${tag}: tap on ${tapped}, pixels ${JSON.stringify(pixels)}, codes ${[...codes]}`).toBe(want);
    seen[want === 'E_A11Y_CLICK_SHADOWED' ? 'shadowed' : want ? 'occluded' : 'none']++;
  }
  // Each outcome occurs: the comparison is not vacuous.
  expect(seen.shadowed > 0 && seen.occluded > 0 && seen.none > 0, JSON.stringify(seen)).toBe(true);
});
