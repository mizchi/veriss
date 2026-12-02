// Differential eval: E_LAYOUT_TEXT_COLLISION (and E_A11Y_TEXT_OBSCURED) against the pixels of the browser.
// Two texts collide where both show: inside the rectangle where their glyph boxes (Range client rects) meet, hiding
// either text (color: transparent) changes pixels. A text painted under an opaque popover changes nothing there (it is
// covered, not crossed); a text that changes no pixel anywhere is entirely obscured. Browser runs only cross-check the
// model; they never accept source.
// Reconstructed from a header popover fix (z-index 1000 → 8000) that the static check still reported.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const widths = [1024, 1280, 1600], height = 800;
const css = `*{box-sizing:border-box;margin:0;padding:0}html,body{margin:0}
body{font:14px/20px sans-serif;color:#333;background:#f2f2f2}
.header{display:flex;justify-content:flex-end;height:80px;padding:20px;background:#fff;position:relative}
.account{position:relative;width:200px;height:40px}
.name{height:40px;width:200px;overflow:hidden;white-space:nowrap}
.info{position:absolute;top:37px;right:0;width:300px}
.popover{position:relative;width:300px;background:#fff;border:1px solid #ddd}
.title{height:48px;padding:14px}
.item{display:flex;height:60px;padding:20px 15px}
.t{width:120px;height:20px}
.d{width:120px;height:20px}
.main{display:flex;width:100%;padding:0 10px}
.tab{display:flex;width:100%;height:100px;background:#fff}
.tip{position:relative;z-index:1000;width:100%;height:100px;padding:10px;background:#eee}
`;
const html = `<header class="header"><div class="account"><p class="name">Account | User</p>
<div class="info"><div class="popover"><h3 class="title">User info</h3>
<div class="item"><div class="t">Language</div><div class="d">English</div></div>
<div class="item"><div class="t">Account</div><div class="d">acc</div></div>
</div></div></div></header>
<main class="main"><div class="tab"><p class="tip">video name video name video name</p></div></main>`;
const texts = ['.name', '.title', '.t', '.d', '.tip'];
const boxes = Object.fromEntries(texts.map(s => [s, {minInlineSize: 1, intrinsicBlockSize: 20}]));
const cases = [
  // The fixed page: the popover's context (8000) paints over the tooltip (1000). Nothing collides.
  {name: 'popover-fixed', css: '.info{z-index:8000}', expect: {collides: false}},
  // Before the fix: the tooltip (1000, later in tree order) paints over the popover and hides its rows.
  {name: 'popover-pre-fix', css: '.info{z-index:1000}', expect: {collides: false, obscured: ['.d', '.t']}},
  // No background on the popover, moved up so its first row lies on the tooltip's line (its text set to the right,
  // under the popover): both texts show where they meet.
  {name: 'popover-transparent', css: '.info{z-index:8000;top:1px}.popover{background:transparent}.tip{text-align:right}', expect: {collides: true}},
  // Moved up into .name's single line, its title starting under .name's text: .name and the title cross.
  {name: 'popover-over-line', css: '.info{z-index:8000;top:0}.popover{background:transparent}.title{padding:0 0 0 120px}', expect: {collides: true}},
];
const holds = (row, width) => row.range && (row.range.minInclusive === false ? width > row.range.min : width >= row.range.min) && (row.range.maxInclusive === false ? width < row.range.max : width <= row.range.max)
  && (!row.heightRange || (height >= row.heightRange.min && height <= row.heightRange.max));
const pairKey = (x, y) => [x, y].sort().join(' ');

for (const sample of cases) {
  test(`${sample.name}: text collisions and obscured text agree with the browser's pixels`, async ({page}) => {
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Page', css: css + sample.css, viewport: {min: 1024, max: 1600, height: {min: 600, max: 1000}}, accessibility: true, integrity: true, boxes});
    const labels = new Map(report.sizes.map(row => [row.path, row.box]));
    const staticPairs = width => new Set(report.diagnostics.filter(d => d.code === 'E_LAYOUT_TEXT_COLLISION' && holds(d, width)).map(d => pairKey(d.box, labels.get(d.other))));
    const staticObscured = width => [...new Set(report.diagnostics.filter(d => d.code === 'E_A11Y_TEXT_OBSCURED' && holds(d, width)).map(d => d.box))].sort();
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}${sample.css}</style></head><body>${html}</body></html>`);
    for (const width of widths) {
      await page.setViewportSize({width, height});
      // Glyph boxes: the client rects of each text's text nodes.
      const glyphs = await page.evaluate(selectors => Object.fromEntries(selectors.map(sel => {
        const el = document.querySelector(sel), range = document.createRange();
        range.selectNodeContents(el);
        return [sel, [...range.getClientRects()].filter(r => r.width > 0 && r.height > 0).map(r => ({x: r.left, y: r.top, w: r.width, h: r.height}))];
      })), texts);
      const shot = clip => page.screenshot({clip, animations: 'disabled'});
      const hidden = async (sel, clip) => {
        await page.evaluate(s => { document.querySelector(s).style.color = 'transparent'; }, sel);
        const out = await shot(clip);
        await page.evaluate(s => { document.querySelector(s).style.color = ''; }, sel);
        return out;
      };
      // Whether `sel`'s text shows anywhere in `clip`: hiding it changes pixels there.
      const shows = async (sel, clip) => !(await shot(clip)).equals(await hidden(sel, clip));
      const browserPairs = new Set();
      for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
        for (const ra of glyphs[texts[i]]) for (const rb of glyphs[texts[j]]) {
          const x = Math.max(ra.x, rb.x), y = Math.max(ra.y, rb.y), r = Math.min(ra.x + ra.w, rb.x + rb.w), b = Math.min(ra.y + ra.h, rb.y + rb.h);
          if (r - x < 1 || b - y < 1) continue;
          const clip = {x: Math.floor(x), y: Math.floor(y), width: Math.ceil(r) - Math.floor(x), height: Math.ceil(b) - Math.floor(y)};
          if (await shows(texts[i], clip) && await shows(texts[j], clip)) browserPairs.add(pairKey(texts[i], texts[j]));
        }
      }
      const browserObscured = [];
      for (const sel of texts) {
        let visible = false;
        for (const r of glyphs[sel]) if (await shows(sel, {x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.w), height: Math.ceil(r.h)})) { visible = true; break; }
        if (!visible) browserObscured.push(sel);
      }
      const s = [...staticPairs(width)].sort(), v = [...browserPairs].sort();
      // Sound: every pair the browser shows crossing is reported. Precise where the fix claims it: a page where nothing
      // crosses in the browser (an opaque popover over text, a line whose slack meets a box) reports nothing.
      for (const pair of v) expect(s, `text-collision at ${width}: the browser shows ${pair} crossing; static ${s}`).toContain(pair);
      expect(v.length > 0, `the case ${sample.expect.collides ? 'collides' : 'does not collide'} in the browser at ${width}`).toBe(sample.expect.collides);
      if (!sample.expect.collides) expect(s, `text-collision at ${width}: nothing crosses in the browser`).toEqual([]);
      expect(staticObscured(width), `text-obscured at ${width}`).toEqual(browserObscured.sort());
      if (sample.expect.obscured) expect(browserObscured.sort()).toEqual(sample.expect.obscured);
    }
  });
}
