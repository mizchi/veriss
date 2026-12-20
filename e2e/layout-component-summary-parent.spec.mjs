// ADR-0031 stage 2: a parent checked against a child's summary (checkChildren). Where the parent gives the child too
// little width (E_LAYOUT_CHILD_HOST), drawing the parent with the child's real markup at the counterexample viewport
// must show the child overflowing (a box of the child leaves its parent's content box on the inline axis), and not
// from the end of the violated range on. As a control, a parent the summary verifies is drawn at the same widths and
// its child must not overflow.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {inferSummary, childPlaceholder, checkChildren} from '../packages/veriss/src/component-summary.mjs';

const page = '*{margin:0}body{display:block}';
const childCSS = '.row{display:grid;grid-template-columns:96px minmax(0,1fr) 96px;gap:8px;padding:0 12px}.row i{display:block;width:16px}';
const childHTML = '<div class="row"><div></div><div><i></i></div><div></div></div>';
const child = inferSummary([analyzeHTML(`<html lang="en"><body>${childHTML}</body></html>`, {name: 'Row', css: page + childCSS, viewport: {min: 0, max: 1200}})], {component: 'Row', file: 'row.html', css: page + childCSS});
const viewport = {min: 200, max: 1200};
const parents = {
  // a(v) = v - 108: the child is violated below 356px.
  narrow: {css: '.p{display:grid;grid-template-columns:100px minmax(0,1fr);gap:8px}', html: slot => `<div class="p"><div class="side"></div>${slot}</div>`},
  // a(v) = max(v, 248): the child always fits (the parent itself overflows the page below 248px, which is not the child).
  roomy: {css: '.p{display:grid;grid-template-columns:minmax(248px,1fr)}', html: slot => `<div class="p">${slot}</div>`},
};
const check = ({css, html}) => {
  const slot = childPlaceholder('Row', 0);
  const markup = html(slot.html);
  const report = analyzeHTML(`<html lang="en"><body>${markup}</body></html>`, {name: 'P', css: page + css, viewport, boxes: {...(markup.includes('side') ? {'.side': {minInlineSize: 0}} : {}), ...slot.boxes}});
  return checkChildren(report, [{name: 'Row', summary: child, ...slot.find(report)}]);
};
const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };

// Whether a box inside the child leaves its parent's content box. (The root itself is not compared with the parent's
// content box: where the parent's own track is wider than the page, that is the parent's overflow, not the child's.
// Over these widths the child is given at least 92px, more than its 24px of padding, so the root fits its track.)
const childOverflows = async (tab, {css, html}, width) => {
  await tab.setViewportSize({width, height: 400});
  await tab.setContent(`<!doctype html><html lang="en"><head><style>${page}${css}${childCSS}</style></head><body>${html(childHTML)}</body></html>`);
  return tab.evaluate(() => {
    const leaves = el => {
      const parent = el.parentElement, p = parent.getBoundingClientRect(), s = getComputedStyle(parent), c = el.getBoundingClientRect();
      const left = p.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), right = p.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
      return c.left < left - 0.01 || c.right > right + 0.01 || [...el.children].some(leaves);
    };
    return [...document.querySelector('.row').children].some(leaves);
  });
};

test('the child overflows at every counterexample of E_LAYOUT_CHILD_HOST, and a verified parent\'s child does not', async ({page: tab}) => {
  expect(child.host.verified.map(r => r.minExact)).toEqual(['248']);
  const narrow = check(parents.narrow), roomy = check(parents.roomy);
  const found = narrow.diagnostics.filter(d => d.code === 'E_LAYOUT_CHILD_HOST');
  expect(found.length).toBeGreaterThan(0);
  expect(narrow.diagnostics.filter(d => d.severity === 'unknown')).toEqual([]);
  expect(roomy.diagnostics.filter(d => /CHILD/.test(d.code))).toEqual([]);
  // The end of what the parent violates: the child fits from there.
  const end = Math.max(...found.map(d => num(d.range.maxExact)));
  expect(end).toBe(356);
  const widths = [...new Set([...found.map(d => d.witness.viewport), end - 1, end, end + 1, 800])].sort((a, b) => a - b);
  const seen = [];
  for (const w of widths) {
    const predicted = found.some(d => (d.range.minInclusive ? w >= num(d.range.minExact) : w > num(d.range.minExact)) && (d.range.maxInclusive ? w <= num(d.range.maxExact) : w < num(d.range.maxExact)));
    seen.push({w, predicted, narrow: await childOverflows(tab, parents.narrow, w), roomy: await childOverflows(tab, parents.roomy, w)});
  }
  for (const {w, predicted, narrow: overflows} of seen) expect(overflows, `narrow parent at ${w}px`).toBe(predicted);
  for (const {w, roomy: overflows} of seen) expect(overflows, `roomy parent at ${w}px`).toBe(false);
  // The counterexamples are real: at least one width overflows and one does not.
  expect(seen.some(s => s.narrow) && seen.some(s => !s.narrow)).toBe(true);
});
