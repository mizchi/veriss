// An absolute box hanging out of its containing block is an error only where that harms the user: an ancestor clips
// it, it grows a scroll container's or the page's scrollable overflow, or it reaches before the start of the page or
// of a scroll container (where nothing scrolls to it). For each case and viewport the browser decides "harm" from the
// DOM — the box cut by an overflow: hidden / clip ancestor, a scroller's scrollWidth/scrollHeight growing past its
// client size when the box is shown, or the box starting before its scroller's (or the page's) origin — and the static
// verdict is "an E_LAYOUT_ABSOLUTE_* error of that box holds at that viewport". They must agree, with one grading: a box
// that grows a scroll range which exists anyway by at most 24px is a warning (W_LAYOUT_ABSOLUTE_SCROLL_GROWTH), not an
// error; making a scroller whose content fits scroll, or growing a range by more, is an error.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const reset = '*{box-sizing:border-box;margin:0;padding:0}ul{list-style:none}';
const menuHTML = '<header class="header"><ul class="menu"><li class="item"><div class="x"></div></li></ul></header><main class="main"></main>';
const menuCSS = `html,body{display:grid;grid-template-columns:minmax(0,1fr)}.header{display:flex;justify-content:flex-end;height:81px;padding:20px;position:relative;background:#fff}.menu{display:flex;justify-content:flex-end;width:100%}.item{position:relative;width:150px;height:39px;background:#eee}.x{position:absolute;top:37px;right:0;width:430px;height:514px;background:#fd0}.main{height:1200px}`;
const timelineHTML = '<div class="pane"><div class="wrap"><div class="caption"><div class="icon"></div><div class="time"><ul class="ruler"></ul><div class="x"></div></div></div><div class="detail"></div></div></div>';
const timelineCSS = `html,body{height:100%}.pane{position:relative;min-width:714px;width:100%;height:400px}.wrap{position:relative;z-index:0;height:100%;overflow:scroll}.caption{display:flex}.icon{display:flex;align-items:center;width:330px;padding:0 20px}.time{display:flex;flex:1;min-width:0;position:relative;margin-left:10px;border-left:2px solid #333}.ruler{flex:1 1 0;height:20px;position:relative}.x{position:absolute;top:20px;left:0;z-index:1;width:19px;background:#f80}.detail{position:relative;z-index:0;height:200px;background:#555}`;
const rowsHTML = '<div class="wrap"><div class="row"><div class="x"></div></div><div class="rows"></div></div>';
const rowsCSS = 'html,body{display:grid;grid-template-columns:minmax(0,1fr)}.wrap{height:300px;overflow:auto}.row{position:relative;height:20px}.x{position:absolute;top:20px;left:0;width:2px;background:#f80}.rows{height:600px}';
const cases = [
  {name: 'popover inside the page (an admin dashboard header)', html: menuHTML, css: menuCSS},
  {name: 'popover cut by an overflow: hidden header', html: menuHTML, css: menuCSS + '.header{overflow:hidden}'},
  {name: 'popover before the left edge of the page', html: menuHTML, css: menuCSS + '.header,.menu{justify-content:flex-start}'},
  {name: 'popover past the right edge of the viewport', html: menuHTML, css: menuCSS + '.x{right:auto;left:0}'},
  {name: 'popover making a short page scroll', html: menuHTML, css: menuCSS + '.main{height:100px}.x{height:900px}'},
  {name: 'popover on a long page', html: menuHTML, css: menuCSS + '.x{height:900px}'},
  {name: 'timeline cursor 10000px (a production ad UI, before its fix)', html: timelineHTML, css: timelineCSS + '.x{height:10000px}'},
  {name: 'timeline cursor 200px (after the fix)', html: timelineHTML, css: timelineCSS + '.x{height:200px}'},
  {name: 'cursor within the scrolled rows', html: rowsHTML, css: rowsCSS + '.x{height:500px}', boxes: {'.wrap': {overflowBlock: 'scroll'}}},
  {name: 'cursor past the scrolled rows', html: rowsHTML, css: rowsCSS + '.x{height:700px}', boxes: {'.wrap': {overflowBlock: 'scroll'}}},
  // The real fixed timeline (20 rows): 3px past rows that scroll anyway (a warning).
  {name: 'cursor 3px past the scrolled rows', html: rowsHTML, css: rowsCSS + '.x{height:603px}', boxes: {'.wrap': {overflowBlock: 'scroll'}}},
  {name: 'cursor making fitting rows scroll by 20px', html: rowsHTML, css: rowsCSS + '.rows{height:200px}.x{height:300px}'},
  {name: 'tip before the start of a scroll container', html: '<div class="wrap"><div class="row"><div class="x"></div></div></div>', css: 'html,body{display:grid;grid-template-columns:minmax(0,1fr)}.wrap{height:300px;overflow:auto}.row{position:relative;height:20px;margin-top:40px}.x{position:absolute;bottom:20px;left:0;width:20px;height:60px;background:#f80}'},
];
const viewports = [[1024, 700], [1280, 900], [1600, 1000]];
const holds = (d, [w, h]) => d.range && (d.range.minInclusive === false ? w > d.range.min : w >= d.range.min) && (d.range.maxInclusive === false ? w < d.range.max : w <= d.range.max)
  && (!d.heightRange || ((d.heightRange.minInclusive === false ? h > d.heightRange.min : h >= d.heightRange.min) && (d.heightRange.maxInclusive === false ? h < d.heightRange.max : h <= d.heightRange.max)));

// The harm the browser shows for the box: clipped by a hidden/clip ancestor of its containing block, a scroll range it
// adds (to an ancestor scroller or the page), or a start before the origin of what would scroll to it.
const harm = () => {
  const x = document.querySelector('.x'), r = x.getBoundingClientRect(), out = [];
  const scrollers = [];
  for (let a = x.offsetParent; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
    const s = getComputedStyle(a), b = a.getBoundingClientRect();
    const pad = {left: b.left + a.clientLeft, top: b.top + a.clientTop, right: b.left + a.clientLeft + a.clientWidth, bottom: b.top + a.clientTop + a.clientHeight};
    for (const [axis, v] of [['x', s.overflowX], ['y', s.overflowY]]) {
      if (v === 'visible') continue;
      const before = axis === 'x' ? r.left < pad.left - 0.5 : r.top < pad.top - 0.5, after = axis === 'x' ? r.right > pad.right + 0.5 : r.bottom > pad.bottom + 0.5;
      if (['hidden', 'clip'].includes(v) && (before || after)) out.push(`clipped by .${a.className} (${axis})`);
      if (['auto', 'scroll'].includes(v) && before) out.push(`before the start of .${a.className} (${axis})`);
    }
    if ([s.overflowX, s.overflowY].some(v => ['auto', 'scroll'].includes(v))) scrollers.push(a);
  }
  if (r.left < -0.5 || r.top < -0.5) out.push('before the page start');
  const root = document.scrollingElement;
  const extent = () => [...scrollers, root].map(e => [e.scrollWidth, e.scrollHeight, e.clientWidth, e.clientHeight]);
  const shown = extent(); x.style.display = 'none'; const hidden = extent(); x.style.display = '';
  shown.forEach(([sw, sh, cw, ch], i) => { const [hw, hh] = hidden[i];
    const name = i < scrollers.length ? '.' + scrollers[i].className : 'the page';
    for (const [s, h, c, dir] of [[sw, hw, cw, 'horizontally'], [sh, hh, ch, 'vertically']])
      if (s > h + 1 && s > c + 1) out.push({what: `grows ${name} ${dir} by ${s - Math.max(h, c)}px`, small: h > c + 1 && s - h <= 24}); });
  return out.map(x => typeof x === 'string' ? {what: x, small: false} : x);
};

for (const c of cases) test(`absolute overhang: ${c.name}`, async ({page}) => {
  const css = reset + c.css;
  const report = analyzeHTML(`<html lang="en"><body>${c.html}</body></html>`, {name: 'Page', css, viewport: {min: 1024, max: 1600, height: {min: 700, max: 1000}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}], ...(c.boxes ? {boxes: c.boxes} : {})});
  expect(report.diagnostics.some(d => d.severity === 'unknown'), JSON.stringify(report.diagnostics.filter(d => d.severity === 'unknown'))).toBe(false);
  const flagged = report.diagnostics.filter(d => d.severity === 'error' && d.box === '.x' && /^E_LAYOUT_ABSOLUTE_/.test(d.code));
  const warned = (report.layoutWarnings ?? []).filter(w => w.code === 'W_LAYOUT_ABSOLUTE_SCROLL_GROWTH' && w.box === '.x');
  // Nothing else is reported for the box (the 430px popover was E_LAYOUT_ITEM_SIZE too).
  expect(report.diagnostics.filter(d => d.severity === 'error' && d.box === '.x' && !/^E_LAYOUT_ABSOLUTE_/.test(d.code)).map(d => d.message)).toEqual([]);
  for (const viewport of viewports) {
    await page.setViewportSize({width: viewport[0], height: viewport[1]});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css}</style></head><body>${c.html}</body></html>`);
    const browser = await page.evaluate(harm);
    const statically = flagged.filter(d => holds(d, viewport)).map(d => `${d.code} ${d.axis} ${d.container}`);
    const warning = warned.filter(w => holds(w, viewport)).map(w => `${w.code} ${w.axis} ${w.container}`);
    const context = `${c.name} at ${viewport}: browser ${JSON.stringify(browser)}, static ${JSON.stringify(statically)}, warned ${JSON.stringify(warning)}`;
    expect(statically.length > 0, context).toBe(browser.some(h => !h.small));
    expect(warning.length > 0, context).toBe(browser.length > 0 && browser.every(h => h.small));
  }
});
