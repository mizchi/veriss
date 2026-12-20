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
