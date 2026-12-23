// ADR-0031 stage 3: children a parent passes are checked at the width of the child's slot, slot(a(v)). Where they do not
// fit (a finding in the parent through the slot), drawing the parent with the child's real markup and the children in
// the slot at a counterexample viewport must show the children leaving the slot's content box, and not from the end of
// the violated range on. As a control, children the slot always has room for are drawn at the same widths and must
// not leave it.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {inferSummary, childPlaceholder, slotPlaceholder, checkSlots, checkChildren} from '../packages/veriss/src/component-summary.mjs';

const page = '*{margin:0}body{display:block}';
// The child: a frame with a heading and a padded body that renders the children. slot(h) = h - 32.
const frameCSS = '.frame{padding:0 8px}.frame h2{font-size:18px}.body{padding:0 8px}';
const frameHTML = body => `<section class="frame"><h2></h2><div class="body">${body}</div></section>`;
const slot = slotPlaceholder(0);
const frameReport = analyzeHTML(`<html lang="en"><body>${frameHTML(slot.html)}</body></html>`, {name: 'Frame', css: page + frameCSS, viewport: {min: 0, max: 1200}, boxes: slot.boxes});
const frame = inferSummary([checkSlots(frameReport, [slot.find(frameReport)])], {component: 'Frame', file: 'frame.html', css: page + frameCSS});
// The parent puts the frame beside a 100px column: a(v) = v - 108.
const parentCSS = '.p{display:grid;grid-template-columns:100px minmax(0,1fr);gap:8px}';
const parentHTML = inner => `<div class="p"><div class="side"></div>${inner}</div>`;
const viewport = {min: 200, max: 1200};
const contents = {
  // a row of two 120px columns and a gap of 8px: 248px wide, so it fits from v = 248 + 108 + 32 = 388.
  wide: {css: '.row{display:grid;grid-template-columns:120px 120px;gap:8px}.row i{display:block}', html: '<div class="row"><i></i><i></i></div>'},
  // a 40px box: the slot is at least 60px wide over these viewports.
  narrow: {css: '.row{width:40px}', html: '<div class="row"></div>'},
};
const check = content => {
  const summary = inferSummary([analyzeHTML(`<html lang="en"><body>${content.html}</body></html>`, {name: 'Children', css: page + parentCSS + content.css, viewport: {min: 0, max: 1200}})], {component: 'Frame-children', css: page + parentCSS + content.css});
  const child = childPlaceholder('Frame', 0);
  const report = analyzeHTML(`<html lang="en"><body>${parentHTML(child.html)}</body></html>`, {name: 'P', css: page + parentCSS, viewport, boxes: {'.side': {minInlineSize: 0}, ...child.boxes}});
  return checkChildren(report, [{name: 'Frame', summary: frame, content: summary, ...child.find(report)}]);
};
const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };

// Whether a box of the children leaves the content box of its parent (the slot's block, then each box inside).
const childrenOverflow = async (tab, content, width) => {
  await tab.setViewportSize({width, height: 400});
  await tab.setContent(`<!doctype html><html lang="en"><head><style>${page}${parentCSS}${frameCSS}${content.css}</style></head><body>${parentHTML(frameHTML(content.html))}</body></html>`);
  return tab.evaluate(() => {
    const leaves = el => {
      const parent = el.parentElement, p = parent.getBoundingClientRect(), s = getComputedStyle(parent), c = el.getBoundingClientRect();
      const left = p.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), right = p.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
      return c.left < left - 0.01 || c.right > right + 0.01 || [...el.children].some(leaves);
    };
    return [...document.querySelector('.body').children].some(leaves);
  });
};

test('children overflow the slot at every counterexample, and children that fit do not', async ({page: tab}) => {
  expect(frame.slots.length).toBe(1);
  expect(frame.slots[0].sizedByContent).toBe(false);
  const wide = check(contents.wide), narrow = check(contents.narrow);
  const found = wide.diagnostics.filter(d => d.severity === 'error' && d.via?.[0]?.slot);
  expect(found.length).toBeGreaterThan(0);
  expect(wide.diagnostics.filter(d => d.severity === 'unknown')).toEqual([]);
  expect(narrow.diagnostics.filter(d => d.severity !== 'info')).toEqual([]);
  expect(narrow.status).toBe('verified');
  const end = Math.max(...found.map(d => num(d.range.maxExact)));
  expect(end).toBe(388);
  const widths = [...new Set([...found.map(d => d.witness.viewport), 300, end - 1, end, end + 1, 800])].sort((a, b) => a - b);
  const seen = [];
  for (const w of widths) {
    const predicted = found.some(d => (d.range.minInclusive ? w >= num(d.range.minExact) : w > num(d.range.minExact)) && (d.range.maxInclusive ? w <= num(d.range.maxExact) : w < num(d.range.maxExact)));
    seen.push({w, predicted, wide: await childrenOverflow(tab, contents.wide, w), narrow: await childrenOverflow(tab, contents.narrow, w)});
  }
  for (const {w, predicted, wide: overflows} of seen) expect(overflows, `wide children at ${w}px`).toBe(predicted);
  for (const {w, narrow: overflows} of seen) expect(overflows, `narrow children at ${w}px`).toBe(false);
  expect(seen.some(s => s.wide) && seen.some(s => !s.wide)).toBe(true);
});

// A slot in a grid whose cells do not depend on their items: the children passed take the cell of the box that stands
// for them, so a root that lays out as an item there as it does in block flow is as wide as it is in a block of the
// cell's width. Each root below is drawn in the second cell of a grid (80px and minmax(0, 1fr)) and in a block as wide
// as that cell; those veriss calls alike (root.gridItem empty) must be as wide in both, and each declaration it names
// must change the width at some viewport (the control).
const cellCSS = '.g{display:grid;grid-template-columns:80px minmax(0,1fr);gap:8px}.g .side{display:block}.b{width:calc(100% - 88px)}.r i{display:block;width:40px;height:4px}';
const alike = ['', 'display:flex', 'display:grid', 'display:list-item', 'padding:0 5px;border-left:3px solid', 'width:50%', 'max-width:100px', 'margin:0 7px', 'position:relative;left:5px'];
const differs = [['grid-column:1', /grid-column/], ['order:-1', /order/], ['display:inline-block', /display: inline-block/], ['margin-left:auto', /margin-left: auto/]];
// (aspect-ratio is named too and kept Unknown, though no browser drew it otherwise in a cell here: 4 / 1 at 300px and
// 640px, with auto, 30px and 300px rows and align-items: start, all as wide as in the block.)
const kept = [['aspect-ratio:4', /aspect-ratio/]];
const gridItemOf = rootCSS => {
  // (Analysed with its own CSS alone: the drawing's heights are for the eye.)
  const css = `${page}.r{${rootCSS}}.r i{display:block;width:40px}`;
  return inferSummary([analyzeHTML(`<html lang="en"><body><div class="r"><i></i></div></body></html>`, {name: 'Children', css, viewport: {min: 0, max: 1200}})], {component: 'children', css}).root.gridItem;
};
const widthsOf = async (tab, rootCSS, width) => {
  await tab.setViewportSize({width, height: 400});
  await tab.setContent(`<!doctype html><html lang="en"><head><style>${page}.r{${rootCSS}}${cellCSS}</style></head><body><div class="g"><i class="side"></i><div class="r"><i></i></div></div><div class="b"><div class="r"><i></i></div></div></body></html>`);
  return tab.evaluate(() => [...document.querySelectorAll('.r')].map(r => r.getBoundingClientRect().width));
};

test('a root veriss calls alike is as wide in a grid cell as in a block of its width; each declaration it names is not', async ({page: tab}) => {
  for (const rootCSS of alike) {
    expect(gridItemOf(rootCSS), rootCSS).toEqual([]);
    for (const w of [300, 640]) {
      const [inCell, inBlock] = await widthsOf(tab, rootCSS, w);
      expect(Math.abs(inCell - inBlock), `${rootCSS || '(plain)'} at ${w}px: ${inCell} in the cell, ${inBlock} in the block`).toBeLessThan(0.01);
    }
  }
  for (const [rootCSS, named] of kept) expect(gridItemOf(rootCSS).join('; '), rootCSS).toMatch(named);
  for (const [rootCSS, named] of differs) {
    expect(gridItemOf(rootCSS).join('; '), rootCSS).toMatch(named);
    const seen = [];
    for (const w of [300, 640]) seen.push(await widthsOf(tab, rootCSS, w));
    expect(seen.some(([inCell, inBlock]) => Math.abs(inCell - inBlock) >= 1), `${rootCSS}: ${JSON.stringify(seen)}`).toBe(true);
  }
});

// The frame with its body a grid (a heading row, then the children): children that do not fit overflow where veriss
// says, and children that fit do not.
test('children passed into a grid slot overflow at every counterexample, and children that fit do not', async ({page: tab}) => {
  const gridCSS = `${frameCSS}.body{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}`;
  const gridHTML = body => `<section class="frame"><h2></h2><div class="body"><b class="t"></b>${body}</div></section>`;
  const s = slotPlaceholder(0);
  const r = analyzeHTML(`<html lang="en"><body>${gridHTML(s.html)}</body></html>`, {name: 'Frame', css: page + gridCSS, viewport: {min: 0, max: 1200}, boxes: {'.t': {minInlineSize: 0}, ...s.boxes}});
  const gridFrame = inferSummary([checkSlots(r, [s.find(r)])], {component: 'Frame', file: 'frame.html', css: page + gridCSS});
  expect(gridFrame.slots[0].item).toBe('grid');
  const checkIn = content => {
    const summary = inferSummary([analyzeHTML(`<html lang="en"><body>${content.html}</body></html>`, {name: 'Children', css: page + parentCSS + content.css, viewport: {min: 0, max: 1200}})], {component: 'Frame-children', css: page + parentCSS + content.css});
    const child = childPlaceholder('Frame', 0);
    const report = analyzeHTML(`<html lang="en"><body>${parentHTML(child.html)}</body></html>`, {name: 'P', css: page + parentCSS, viewport, boxes: {'.side': {minInlineSize: 0}, ...child.boxes}});
    return checkChildren(report, [{name: 'Frame', summary: gridFrame, content: summary, ...child.find(report)}]);
  };
  const wide = checkIn(contents.wide), narrow = checkIn(contents.narrow);
  const found = wide.diagnostics.filter(d => d.severity === 'error' && d.via?.[0]?.slot);
  expect(found.length).toBeGreaterThan(0);
  expect(wide.diagnostics.filter(d => d.severity === 'unknown')).toEqual([]);
  expect(narrow.status).toBe('verified');
  const end = Math.max(...found.map(d => num(d.range.maxExact)));
  const overflow = async (content, width) => {
    await tab.setViewportSize({width, height: 400});
    await tab.setContent(`<!doctype html><html lang="en"><head><style>${page}${parentCSS}${gridCSS}${content.css}</style></head><body>${parentHTML(gridHTML(content.html))}</body></html>`);
    return tab.evaluate(() => {
      const leaves = el => {
        const parent = el.parentElement, p = parent.getBoundingClientRect(), st = getComputedStyle(parent), c = el.getBoundingClientRect();
        const left = p.left + parseFloat(st.borderLeftWidth) + parseFloat(st.paddingLeft), right = p.right - parseFloat(st.borderRightWidth) - parseFloat(st.paddingRight);
        return c.left < left - 0.01 || c.right > right + 0.01 || [...el.children].some(leaves);
      };
      return [...document.querySelector('.body').children].some(leaves);
    });
  };
  const seen = [];
  for (const w of [...new Set([300, end - 1, end, end + 1, 800])].sort((a, b) => a - b)) {
    const predicted = found.some(d => (d.range.minInclusive ? w >= num(d.range.minExact) : w > num(d.range.minExact)) && (d.range.maxInclusive ? w <= num(d.range.maxExact) : w < num(d.range.maxExact)));
    seen.push({w, predicted, wide: await overflow(contents.wide, w), narrow: await overflow(contents.narrow, w)});
  }
  for (const {w, predicted, wide: overflows} of seen) expect(overflows, `wide children at ${w}px`).toBe(predicted);
  for (const {w, narrow: overflows} of seen) expect(overflows, `narrow children at ${w}px`).toBe(false);
  expect(seen.some(x => x.wide) && seen.some(x => !x.wide)).toBe(true);
});
