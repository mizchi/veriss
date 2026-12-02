// Differential eval: paint order of in-flow boxes (CSS 2 Appendix E) against the browser's pixels and hit testing.
// Inside one stacking context the backgrounds of in-flow, non-positioned block-level boxes paint (step 4) before all
// in-flow text (step 7): earlier text that overflows into a later block's opaque background shows on top of it. Flex
// and grid items paint atomically in tree order with the text, and positioned boxes or stacking contexts after it: those
// do cover earlier text. A text is hidden where hiding it (color: transparent) changes no pixel of its glyph boxes.
// Hit testing is not painting: away from the glyphs the later block's box takes the pointer (E_A11Y_OCCLUDED stays).
// Browser runs only cross-check the model; they never accept source.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const width = 800, height = 600;
const css = `*{box-sizing:border-box;margin:0;padding:0}html,body{margin:0}
body{font:16px/20px sans-serif;color:#000;background:#fff;width:400px}
.a{height:0}
.t,.c{height:20px;width:200px}
.b{height:60px;background:#c00}
.d{height:60px;background:#00c}
.w{display:flex;flex-direction:column}
.w>.a,.w>.b,.w>.i{flex:none}
`;
const pair = (inner = '', tag = 'p') => `<div class="a"><${tag} class="t"${tag === 'a' ? ' href="#x"' : ''}>Hello text</${tag}></div><div class="b">${inner}</div>`;
const cases = [
  // The earlier text paints over the later block's background.
  {name: 'later block', html: pair(), hidden: false},
  {name: 'later flex container', html: pair(), css: '.b{display:flex}', hidden: false},
  {name: 'later grid container', html: pair(), css: '.b{display:grid}', hidden: false},
  {name: 'plain block inside the later block', html: pair('<div class="d"></div>'), css: '.b{background:none}', hidden: false},
  {name: 'later block-level button', html: '<div class="a"><p class="t">Hello text</p></div><button class="b"></button>', css: '.b{display:block;width:400px;border:0}', hidden: false},
  {name: 'later block in the same flex item', html: `<div class="w"><div class="i">${pair()}</div></div>`, hidden: false},
  {name: 'later block in the same relative layer', html: `<div style="position:relative">${pair()}</div>`, hidden: false},
  {name: 'relative text', html: pair(), css: '.t{position:relative}', hidden: false},
  // The later box paints over the earlier text.
  {name: 'later relative block', html: pair(), css: '.b{position:relative}', hidden: true},
  {name: 'later isolated block', html: pair(), css: '.b{isolation:isolate}', hidden: true},
  {name: 'later flex item', html: `<div class="w">${pair()}</div>`, hidden: true},
  {name: 'block inside a later flex item', html: `<div class="w">${pair('<div class="d"></div>')}</div>`, css: '.w>.b{background:none}', hidden: true},
  {name: 'later relative block in a relative layer', html: `<div style="position:relative">${pair()}</div>`, css: '.b{position:relative}', hidden: true},
  // A block-level link: its text shows over the later block, but the later box takes the pointer beside the glyphs.
  {name: 'block link under a later block', html: pair('', 'a'), css: '.t{display:block}', hidden: false, occluded: true},
  {name: 'block link under a later relative block', html: pair('', 'a'), css: '.t{display:block}.b{position:relative}', hidden: true, occluded: true},
  // Two texts: the later one on the cover's background.
  {name: 'two texts, later block', html: pair('<p class="c">World</p>'), hidden: false, collides: true},
  {name: 'two texts, later flex item', html: `<div class="w">${pair('<p class="c">World</p>')}</div>`, hidden: true, collides: false},
];
const boxes = {'.t': {minInlineSize: 1, intrinsicBlockSize: 20}, '.c': {minInlineSize: 1, intrinsicBlockSize: 20}};

for (const sample of cases) {
  test(`${sample.name}: hidden text and occlusion agree with the browser`, async ({page}) => {
    const body = sample.html;
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css: css + (sample.css ?? ''), viewport: {min: width, max: width, height: {min: height, max: height}}, accessibility: true, integrity: true, boxes: body.includes('class="c"') ? boxes : {'.t': boxes['.t']}});
    expect(report.diagnostics.filter(d => d.severity === 'unknown' && d.code !== 'U_A11Y_CONTRAST')).toEqual([]);
    const of = code => report.diagnostics.filter(d => d.code === code && d.box === '.t');
    await page.setViewportSize({width, height});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}${sample.css ?? ''}</style></head><body>${body}</body></html>`);
    const glyphs = sel => page.evaluate(s => { const range = document.createRange(); range.selectNodeContents(document.querySelector(s)); const r = range.getClientRects()[0]; return {x: r.left, y: r.top, w: r.width, h: r.height}; }, sel);
    const g = await glyphs('.t');
    const clip = {x: Math.floor(g.x), y: Math.floor(g.y), width: Math.ceil(g.w), height: Math.ceil(g.h)};
    const shows = async (sel, at) => {
      const before = await page.screenshot({clip: at, animations: 'disabled'});
      await page.evaluate(s => { document.querySelector(s).style.color = 'transparent'; }, sel);
      const after = await page.screenshot({clip: at, animations: 'disabled'});
      await page.evaluate(s => { document.querySelector(s).style.color = ''; }, sel);
      return !before.equals(after);
    };
    const hidden = !(await shows('.t', clip));
    expect(hidden, 'the browser hides the text as the case says').toBe(sample.hidden);
    expect(of('E_A11Y_TEXT_OBSCURED').length > 0, `E_A11Y_TEXT_OBSCURED (browser: ${hidden ? 'hidden' : 'shows'})`).toBe(hidden);
    expect(of('E_A11Y_TEXT_START_OBSCURED').length > 0, 'E_A11Y_TEXT_START_OBSCURED').toBe(hidden);
    // Hit testing at the glyphs follows painting: the text, or the box over it. (With a second text on the cover, that
    // text's line, later in tree order, takes the pointer.)
    if (sample.collides === undefined) {
      const hit = await page.evaluate(({x, y}) => { const e = document.elementFromPoint(x, y); return e?.closest('.t') ? 't' : 'other'; }, {x: g.x + g.w / 2, y: g.y + g.h / 2});
      expect(hit, 'elementFromPoint at the glyphs').toBe(hidden ? 'other' : 't');
    }
    if (sample.occluded !== undefined) {
      // Beside the glyphs (inside the link's box): the later block's box takes the pointer in every case.
      const beside = await page.evaluate(() => { const b = document.querySelector('.t').getBoundingClientRect(); const e = document.elementFromPoint(b.right - 3, b.top + b.height / 2); return e?.closest('.t') ? 't' : 'other'; });
      expect(beside, 'elementFromPoint beside the glyphs').toBe(sample.occluded ? 'other' : 't');
      expect(of('E_A11Y_OCCLUDED').length > 0, 'E_A11Y_OCCLUDED').toBe(sample.occluded);
      expect(of('E_A11Y_FOCUS_OBSCURED').length > 0, 'E_A11Y_FOCUS_OBSCURED (the focused link is entirely hidden)').toBe(hidden);
    }
    if (sample.collides !== undefined) {
      const c = await glyphs('.c');
      const x = Math.max(g.x, c.x), y = Math.max(g.y, c.y), r = Math.min(g.x + g.w, c.x + c.w), b = Math.min(g.y + g.h, c.y + c.h);
      const at = {x: Math.floor(x), y: Math.floor(y), width: Math.ceil(r) - Math.floor(x), height: Math.ceil(b) - Math.floor(y)};
      const both = await shows('.t', at) && await shows('.c', at);
      expect(both, 'both texts show where they meet').toBe(sample.collides);
      expect(report.diagnostics.some(d => d.code === 'E_LAYOUT_TEXT_COLLISION'), 'E_LAYOUT_TEXT_COLLISION').toBe(sample.collides);
    }
  });
}
