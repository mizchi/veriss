// Differential eval: what a cover hides is decided against the content it lies over (CSS 2 Appendix E), not against the
// box that holds that content. A scroll container whose end runs under a later box: the backgrounds of in-flow,
// non-positioned block-level boxes paint (step 4) before all in-flow text (step 7), so a later block's background lies
// under the text at the end of the scroll range (no E_A11Y_SCROLL_END_COVERED, no U_A11Y_SCROLLED_COVER). A positioned
// box, a stacking context, or a flex or grid item paints over it; a later block's background paints over an earlier
// box's background. The same for an inert button's text (W_A11Y_INERT_SHOWN while its text shows).
// A text (or box) is hidden where hiding it (color, or background, transparent) changes no pixel of it, scrolled to the
// end. WebKit paints the content of a scroll container that scrolls above the in-flow content around it (a layer of its
// own): a later flex item, or a later block over a box without text, hides nothing there. Chromium and Firefox follow
// CSS 2, and so does the check; the WebKit cases are recorded as WebKit paints them.
// Browser runs only cross-check the model; they never accept source.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const width = 800, height = 600;
const css = `*{margin:0;padding:0;box-sizing:border-box}html,body{background:#fff}body{width:400px;font:16px/20px sans-serif;color:#000}
.a{height:60px}
.list{overflow-y:auto;height:100px;width:300px}
.i{height:20px;width:200px}
.cover{height:40px;width:300px;background:#c00}
`;
// The scroll container is 100px tall in a 60px box: the later cover lies over its last 40px.
const scroller = (last = '<p class="i last">Last</p>') => `<main><div class="a"><div class="list"><p class="i">One</p><p class="i">Two</p><p class="i">Three</p><p class="i">Four</p><p class="i">Five</p><p class="i">Six</p>${last}</div></div><div class="cover"></div></main>`;
const flex = 'main{display:flex;flex-direction:column}.a,.cover{flex:none}';
const cases = [
  // The text at the end shows over the later block's background.
  {name: 'later block', html: scroller(), hidden: false},
  {name: 'later block, relative text', html: scroller(), css: '.last{position:relative}', hidden: false},
  {name: 'later block, flex items in the scroll container', html: scroller(), css: '.list{display:flex;flex-direction:column}.list>.i{flex:none}', hidden: false},
  // Hit testing is not painting: beside the link's glyphs the later block takes the pointer (WebKit: the scroll
  // container's content, painted above), so the occlusion Unknown of the control stays.
  {name: 'later block, block link', html: scroller('<a class="i last" href="#x">Last</a>'), css: '.last{display:block}', hidden: false, pointer: 'cover', webkitPointer: 'last'},
  {name: 'later block, relative scroll container', html: scroller(), css: '.list{position:relative}', hidden: false},
  // The later box paints over it.
  {name: 'later relative block', html: scroller(), css: '.cover{position:relative}', hidden: true},
  {name: 'later isolated block', html: scroller(), css: '.cover{isolation:isolate}', hidden: true},
  {name: 'later flex item', html: scroller(), css: flex, hidden: true, webkit: false},
  {name: 'later block over a focusable box without text', html: scroller('<div class="i last" tabindex="0"></div>'), css: '.last{background:#0c0}', hidden: true, box: true, webkit: false},
];
const options = {name: 'P', viewport: {min: width, max: width, height: {min: height, max: height}}, accessibility: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}], scrollIntent: 'css', boxes: {'.i': {minInlineSize: 0, intrinsicBlockSize: 20}}};
const otherUnknowns = report => report.diagnostics.filter(d => d.severity === 'unknown' && !['U_A11Y_CONTRAST', 'U_A11Y_SCROLLED_COVER', 'U_A11Y_TARGET_SIZE'].includes(d.code));

// Whether hiding `sel` (its color, or its background for a box) changes no pixel of `at`.
const hiddenAt = async (page, sel, at, box) => {
  const before = await page.screenshot({clip: at, animations: 'disabled'});
  await page.evaluate(({s, b}) => { const e = document.querySelector(s); if (b) e.style.background = 'transparent'; else e.style.color = 'transparent'; }, {s: sel, b: box});
  const after = await page.screenshot({clip: at, animations: 'disabled'});
  await page.evaluate(s => { document.querySelector(s).removeAttribute('style'); }, sel);
  return before.equals(after);
};

for (const sample of cases) {
  test(`scroll-end: ${sample.name}: the end of the scroll range is covered as the browser paints it`, async ({page, browserName}) => {
    const report = analyzeHTML(`<html lang="en"><body>${sample.html}</body></html>`, {...options, css: css + (sample.css ?? '')});
    expect(otherUnknowns(report)).toEqual([]);
    const flagged = report.diagnostics.some(d => d.code === 'E_A11Y_SCROLL_END_COVERED' && d.box.endsWith('.last'));
    const scrolled = report.diagnostics.some(d => d.code === 'U_A11Y_SCROLLED_COVER' && d.rule === 'text-start-obscured');
    await page.setViewportSize({width, height});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}${sample.css ?? ''}</style></head><body>${sample.html}</body></html>`);
    const g = await page.evaluate(box => {
      const list = document.querySelector('.list'); list.scrollTop = list.scrollHeight;
      const last = document.querySelector('.last');
      let r = last.getBoundingClientRect();
      if (!box) { const range = document.createRange(); range.selectNodeContents(last); r = range.getClientRects()[0]; }
      return {x: r.left, y: r.top, w: r.width, h: r.height, scrolled: list.scrollTop > 0};
    }, Boolean(sample.box));
    expect(g.scrolled, 'the scroll container scrolls').toBe(true);
    const hidden = await hiddenAt(page, '.last', {x: Math.floor(g.x), y: Math.floor(g.y), width: Math.ceil(g.w), height: Math.ceil(g.h)}, Boolean(sample.box));
    const expected = browserName === 'webkit' && sample.webkit !== undefined ? sample.webkit : sample.hidden;
    expect(hidden, `${browserName} ${hidden ? 'hides' : 'shows'} it scrolled to the end`).toBe(expected);
    // The check follows CSS 2 (Chromium and Firefox).
    expect(flagged, 'E_A11Y_SCROLL_END_COVERED').toBe(sample.hidden);
    expect(scrolled, 'U_A11Y_SCROLLED_COVER (a cover over the content of the scroll container)').toBe(sample.hidden);
    if (expected === sample.hidden) expect(flagged, `E_A11Y_SCROLL_END_COVERED agrees with ${browserName}`).toBe(hidden);
    if (sample.pointer) {
      const beside = await page.evaluate(() => { const b = document.querySelector('.last').getBoundingClientRect(); const e = document.elementFromPoint(b.right - 3, b.top + b.height / 2); return e?.closest('.last') ? 'last' : e?.closest('.cover') ? 'cover' : 'other'; });
      expect(beside, 'elementFromPoint beside the glyphs').toBe(browserName === 'webkit' ? sample.webkitPointer : sample.pointer);
      expect(report.diagnostics.some(d => d.code === 'U_A11Y_SCROLLED_COVER' && d.rule === 'occluded-target'), 'the occlusion Unknown of the link').toBe(true);
    }
  });
}

// inert-shown: an inert button whose text overflows into a later box.
const inertCSS = `*{box-sizing:border-box;margin:0;padding:0}html,body{margin:0}
body{font:16px/20px sans-serif;color:#000;background:#fff;width:400px}
.a{height:0}
.t{display:block;height:20px;width:200px;border:0;background:none;font:inherit;color:#000;text-align:left;appearance:none}
.b{height:60px;background:#c00}
`;
const inertPair = '<div class="a"><button class="t" type="button" inert>Hello text</button></div><div class="b"></div>';
for (const [name, html, extra, shown] of [
  ['a later block\'s background', inertPair, '', true],
  ['nothing', inertPair, '.b{background:none}', true],
  ['a later relative block', inertPair, '.b{position:relative}', false],
  ['a later flex item', `<div class="w">${inertPair}</div>`, '.w{display:flex;flex-direction:column}.a,.b{flex:none}', false],
]) test(`inert-shown: an inert button's text under ${name} is ${shown ? 'shown' : 'hidden'}`, async ({page, browserName}) => {
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: inertCSS + extra, viewport: {min: width, max: width, height: {min: height, max: height}}, accessibility: true, boxes: {'.t': {minInlineSize: 1, intrinsicBlockSize: 20}}});
  const warned = report.accessibility.warnings.some(w => w.code === 'W_A11Y_INERT_SHOWN' && w.box === '.t');
  await page.setViewportSize({width, height});
  await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${inertCSS}${extra}</style></head><body>${html}</body></html>`);
  const g = await page.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('.t')); const r = range.getClientRects()[0]; return {x: r.left, y: r.top, w: r.width, h: r.height}; });
  const hidden = await hiddenAt(page, '.t', {x: Math.floor(g.x), y: Math.floor(g.y), width: Math.ceil(g.w), height: Math.ceil(g.h)}, false);
  expect(!hidden, `${browserName} ${hidden ? 'hides' : 'shows'} the text`).toBe(shown);
  expect(warned, 'W_A11Y_INERT_SHOWN').toBe(shown);
});
