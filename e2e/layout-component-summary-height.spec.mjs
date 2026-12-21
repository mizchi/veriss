// ADR-0031, the child's height: a parent checked with its children's summaries places the boxes after a child by the
// height the summary gives, and finds a fixed height too small for it. Drawing the parent with the child's real markup
// (and the children passed in its slot) must put the box after the child where the analysis put it, make the parent
// as tall, and overflow the fixed height exactly over the widths the analysis reported. As a control, a fixed height
// that holds the child at every width is drawn too and must not overflow.
import {test, expect} from '@playwright/test';
import {analyzeStates, boundary} from '../packages/adapter-core/src/index.mjs';
import {inferSummary} from '../packages/veriss/src/component-summary.mjs';

const pageCSS = '*{margin:0}';
const height = {min: 480, max: 900};
const overlay = [{name: 'overlay', inlineSize: 0, blockSize: 0}];
const summarize = (name, component, slotted = false) => inferSummary(analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}}), {component: name, css: pageCSS + component.css,
  blocks: analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, scrollbars: overlay, ...(slotted ? {viewport: {min: 0, max: 1200, height: {min: 0, max: 100000}}, slotHeights: true} : {viewport: {min: 0, max: 1200, height}})})});
// Card: two 150px boxes that wrap below 300px (40px tall there, 20px from 300px on).
const card = {html: '<div class="w"><i class="a"></i><i class="b"></i></div>', css: '.w{display:flex;flex-wrap:wrap}.a,.b{display:block;width:150px;height:20px}'};
// Frame: a 20px heading over a body with 8px of padding above and below, which renders the children.
const frame = {html: slot => `<section class="f"><h2 class="t"></h2><div class="body">${slot}</div></section>`, css: '.t{height:20px}.body{padding:8px 0}'};
const summaries = {
  Card: summarize('Card', {states: [{html: card.html, choices: {}}], css: card.css}),
  Frame: summarize('Frame', {states: [{html: frame.html(boundary('slot', 'children', undefined, [], [], 1)), choices: {}}], css: frame.css}, true),
};
// The parents: the child in a main, a 10px box after it; the children the Frame gets are the Card's markup.
const cases = {
  card: {summarized: boundary('component', 'Card', undefined, [], [], 1), expanded: card.html, css: card.css},
  frame: {summarized: `${boundary('component', 'Frame', undefined, [], [], 1)}<!--isle-children:0-->${card.html}<!--/isle-children:0-->`, expanded: frame.html(card.html), css: frame.css + card.css},
};
const viewport = {min: 200, max: 1200, height};
const analyse = (c, css) => analyzeStates({states: [{html: `<main class="p">${c.summarized}</main><p class="after"></p>`, choices: {}}], css: (c === cases.frame ? card.css : '') + css},
  {pageCSS, viewport, scrollbars: overlay, boxes: {'.after': {minInlineSize: 0, intrinsicBlockSize: 10}}, summaries});
const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };
const inRange = (r, w) => (r.minInclusive ? w >= num(r.minExact) : w > num(r.minExact)) && (r.maxInclusive ? w <= num(r.maxExact) : w < num(r.maxExact));
const predicted = (report, box, w, key) => report.sizes.filter(s => s.box === box && inRange(s.range, w)).map(s => num(s.rect[key].constant));

const draw = async (tab, c, css, width) => {
  await tab.setViewportSize({width, height: 600});
  await tab.setContent(`<!doctype html><html lang="en"><head><style>${pageCSS}${c.css}${css}.after{height:10px}</style></head><body><main class="p">${c.expanded}</main><p class="after"></p></body></html>`);
  return tab.evaluate(() => {
    const p = document.querySelector('.p'), inner = p.firstElementChild;
    return {after: document.querySelector('.after').getBoundingClientRect().top, parent: p.getBoundingClientRect().height, overflows: inner.getBoundingClientRect().bottom > p.getBoundingClientRect().bottom + 0.01};
  });
};

for (const [name, c] of Object.entries(cases)) test(`${name}: the boxes after the child, the parent's height and a fixed height, as drawn`, async ({page: tab}) => {
  const free = analyse(c, ''), tightCSS = name === 'card' ? '.p{height:30px;overflow:hidden}' : '.p{height:60px;overflow:hidden}', roomyCSS = name === 'card' ? '.p{height:40px;overflow:hidden}' : '.p{height:76px;overflow:hidden}';
  const tight = analyse(c, tightCSS), roomy = analyse(c, roomyCSS);
  expect(free.status, JSON.stringify(free.states[0].report.diagnostics)).toBe('verified');
  expect(roomy.status).toBe('verified');
  expect(tight.status).toBe('violated');
  const found = tight.states[0].report.diagnostics.filter(d => d.severity === 'error' && d.axis === 'block');
  expect(found.length).toBeGreaterThan(0);
  const report = free.states[0].report;
  for (const w of [200, 250, 299, 300, 301, 600, 1200]) {
    const drawn = await draw(tab, c, '', w);
    const after = [...new Set(predicted(report, '.after', w, 'blockStart'))], parent = [...new Set(predicted(report, '.p', w, 'blockSize'))];
    expect(after, `${name}: the box after at ${w}px`).toEqual([drawn.after]);
    expect(parent, `${name}: the parent's height at ${w}px`).toEqual([drawn.parent]);
    const overflow = found.some(d => inRange(d.range, w));
    expect((await draw(tab, c, tightCSS, w)).overflows, `${name}: ${tightCSS} at ${w}px`).toBe(overflow);
    expect((await draw(tab, c, roomyCSS, w)).overflows, `${name}: ${roomyCSS} at ${w}px`).toBe(false);
  }
});
