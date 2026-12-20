// ADR-0031 stage 1: a component's summary (inferSummary) says at which host widths every state fits and at which one
// overflows. Each component is drawn in a host of a given width at the inferred ends ±1px and at points inside each
// range; a box overflows where its border box leaves its parent's content box on the inline axis. The browser must show
// an overflow exactly at the violated widths. As a control, moving each end of the verified range 1px inward (and
// outward) must make the prediction wrong at some sampled width, so the samples tell the ends apart.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {inferSummary} from '../packages/veriss/src/component-summary.mjs';

const page = '*{margin:0}body{display:block}';
const viewport = {min: 0, max: 1200, height: {min: 300, max: 900}};
const rowCSS = '.row{display:grid;grid-template-columns:96px minmax(0,1fr) 96px;gap:8px;padding:0 12px}.row>div{height:10px}.row i{display:block;height:4px}';
const row = width => `<div class="row"><div></div><div><i style="width:${width}px"></i></div><div></div></div>`;
const cases = [
  // The ADR's example: verified from 248px, E_LAYOUT_TRACKS below 232px.
  {name: '96px / minmax(0, 1fr) / 96px, a 16px box in the middle', css: rowCSS, states: [row(16)]},
  // Two states: the one with the 40px box decides (verified from 272px).
  {name: 'two states, a 16px or a 40px box in the middle', css: rowCSS, states: [row(16), row(40)]},
  // An end that is not an integer: 3fr / 7fr with a 50px box in the first column fits from 500/3px.
  {name: '3fr / 7fr, a 50px box in the first column', css: '.row{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,7fr)}.row>div{height:10px}.row i{display:block;width:50px;height:4px}', states: ['<div class="row"><div><i></i></div><div></div></div>']},
  // gap and padding that do not add up to an integer with the fr share: (h - 2 * 7.5 - 2 * 5) / 3 >= 33.25.
  {name: 'three minmax(0, 1fr) columns, gap 7.5px, a 33.25px box', css: '.row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7.5px;padding:0 5px}.row>div{height:10px}.row i{display:block;width:33.25px;height:4px}', states: ['<div class="row"><div><i></i></div><div></div><div></div></div>']},
];

const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive ? w >= num(r.minExact) : w > num(r.minExact)) && (r.maxInclusive ? w <= num(r.maxExact) : w < num(r.maxExact));
const predict = (host, w) => host.verified.some(r => holds(r, w)) ? 'fits' : host.violated.some(r => holds(r, w)) ? 'overflows' : 'unknown';

// Whether a box of the component leaves its parent's content box on the inline axis (LayoutUnit rounding aside).
const overflowAt = (page, width) => page.evaluate(width => {
  document.querySelectorAll('.host').forEach(h => { h.style.width = `${width}px`; });
  const out = el => {
    for (const child of el.children) {
      const p = el.getBoundingClientRect(), s = getComputedStyle(el), c = child.getBoundingClientRect();
      const left = p.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), right = p.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
      if (c.left < left - 0.01 || c.right > right + 0.01 || out(child)) return true;
    }
    return false;
  };
  return [...document.querySelectorAll('.host')].some(out);
}, width);

for (const c of cases) test(`the summary's host widths are where the browser fits: ${c.name}`, async ({page: tab}) => {
  const summary = inferSummary({states: c.states.map((html, i) => ({choices: {state: i}, report: analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'C', css: page + c.css, viewport})}))}, {css: page + c.css});
  expect(summary.host.unknown).toEqual([]);
  expect(summary.host.verified).toHaveLength(1);
  const [verified] = summary.host.verified;
  expect(verified.maxExact).toBe('1200');
  const end = num(verified.minExact);
  await tab.setViewportSize({width: 1300, height: 600});
  await tab.setContent(`<!doctype html><html lang="en"><head><style>${page}${c.css}</style></head><body>${c.states.map(html => `<div class="host">${html}</div>`).join('')}</body></html>`);
  // The end ±1px and the integers around it, and points inside each range.
  const widths = [...new Set([Math.floor(end) - 1, Math.floor(end), Math.ceil(end), Math.ceil(end) + 1,
    ...[...summary.host.violated, verified].flatMap(r => [0.25, 0.5, 0.75].map(t => Math.round(num(r.minExact) + (num(r.maxExact) - num(r.minExact)) * t)))])].sort((a, b) => a - b);
  const seen = [];
  for (const w of widths) seen.push({w, predicted: predict(summary.host, w), overflows: await overflowAt(tab, w)});
  for (const {w, predicted, overflows} of seen) expect(overflows ? 'overflows' : 'fits', `at ${w}px (verified ${verified.minExact})`).toBe(predicted);
  // Control: the verified range moved 1px inward, or outward, at its lower end is wrong at some sampled width.
  for (const move of [1, -1]) {
    const moved = {...summary.host, verified: [{...verified, minExact: String(end + move)}], violated: [{minExact: '0', maxExact: String(end + move), minInclusive: true, maxInclusive: false}]};
    expect(seen.some(({w, overflows}) => predict(moved, w) !== (overflows ? 'overflows' : 'fits')), `moving the end by ${move}px is caught`).toBe(true);
  }
});
