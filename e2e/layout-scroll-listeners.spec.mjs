// scroll-blocked from listeners (#51): what the listeners option claims, in the browsers. A non-passive wheel listener
// that cancels, on a root of the page, stops the wheel from scrolling the page anywhere (Chromium, Firefox, WebKit); in a
// frame, only where the frame is (a wheel turn beside it scrolls). The same for a touchmove listener and a swipe
// (Chromium, touch events). A passive listener cannot cancel: the page scrolls. The analysis reports the page or the
// frame exactly where the browser does not scroll.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const css = 'html{color:#000;background:#fff}body{margin:0}main{display:block}.f{display:block;height:3000px}.ad{display:block;width:300px;height:250px;border:0}';
// The script registers the listener; the listeners option says what a capture step would read.
const script = (target, type, passive) => `<script>(${target === 'window' ? 'window' : target === 'document' ? 'document' : `document.${target === 'html' ? 'documentElement' : 'body'}`}).addEventListener('${type}', e => e.preventDefault(), {passive: ${passive}});</script>`;
const doc = (body, extra = '') => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><style>${css}</style></head><body>${body}${extra}</body></html>`;
const frameDoc = listener => `<!doctype html><html><body style="margin:0;height:250px;background:#eee">${listener}</body></html>`;
const reportOf = (listeners, withFrame) => analyzeHTML(`<html lang="en"><body><main>${withFrame ? '<iframe class="ad" title="Ad" src="about:blank"></iframe>' : ''}<div class="f"></div></main></body></html>`,
  {name: 'L', css, accessibility: true, listeners, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], viewport: {min: 400, max: 400, height: {min: 600, max: 600}}});
const blocked = r => [...r.accessibility.warnings, ...r.diagnostics].filter(d => /_A11Y_SCROLL_BLOCKED$/.test(d.code)).map(d => d.box);

const cases = [
  // [where, target, passive]
  ['page', 'document', false], ['page', 'window', false], ['page', 'body', false], ['page', 'document', true],
  ['frame', 'document', false], ['frame', 'document', true],
];

const load = async (page, where, target, type, passive) => {
  const listener = script(target, type, passive);
  if (where === 'page') await page.setContent(doc('<main><div class="f"></div></main>', listener));
  else {
    await page.setContent(doc(`<main><iframe class="ad" title="Ad" srcdoc="${frameDoc(listener).replace(/"/g, '&quot;')}"></iframe><div class="f"></div></main>`));
    // The frame's script must have run before the first gesture.
    await expect.poll(() => page.frames()[1]?.evaluate(() => document.readyState).catch(() => null)).toBe('complete');
    // And painted twice, so the compositor knows the frame's blocking handler region.
    await page.frames()[1].evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.waitForTimeout(300);
  }
  // (The scroll offset outlives setContent.)
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
};

test('a wheel listener that cancels stops scrolling where the analysis says', async ({page}) => {
  await page.setViewportSize({width: 400, height: 600});
  for (const [where, target, passive] of cases) {
    const r = reportOf([{...(where === 'frame' ? {frame: 'iframe.ad'} : {}), target, type: 'wheel', passive}], where === 'frame');
    const scrolled = [];
    for (const [x, y] of [[150, 120], [370, 400]]) {
      await load(page, where, target, 'wheel', passive);
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(400);
      scrolled.push(await page.evaluate(() => scrollY > 0));
    }
    // On the frame (150, 120) and beside it (370, 400).
    const expected = passive ? [] : where === 'page' ? ['html@L'] : ['.ad'];
    expect(blocked(r), `${where} ${target} passive=${passive}`).toEqual(expected);
    expect(scrolled, `${where} ${target} passive=${passive}: scrolled on / beside the frame`).toEqual(passive ? [true, true] : where === 'page' ? [false, false] : [false, true]);
  }
});

test('a touchmove listener that cancels stops swipes where the analysis says (Chromium)', async ({browser}) => {
  test.skip(test.info().project.name !== 'chromium', 'touch events through the Chrome DevTools Protocol (Chromium only)');
  test.setTimeout(120_000);
  const context = await browser.newContext({viewport: {width: 400, height: 600}, hasTouch: true, isMobile: true});
  const page = await context.newPage(), cdp = await context.newCDPSession(page);
  for (const [where, target, passive] of cases) {
    const scrolled = [];
    for (const [x, y] of [[150, 120], [370, 400]]) {
      await load(page, where, target, 'touchmove', passive);
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
      // (One move a frame, as a finger does.)
      for (let dy = 10; dy <= 100; dy += 10) { await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y - dy}]}); await page.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      await page.waitForTimeout(300);
      scrolled.push(await page.evaluate(() => scrollY > 0));
    }
    expect(scrolled, `${where} ${target} passive=${passive}: scrolled on / beside the frame`).toEqual(passive ? [true, true] : where === 'page' ? [false, false] : [false, true]);
  }
  await context.close();
});
