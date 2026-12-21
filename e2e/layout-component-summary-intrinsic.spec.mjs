// ADR-0031, the child's own width: a parent checked with its children's summaries sizes a column (an auto track, a
// flex item sized by its content) by the min-content and max-content widths the summary gives, and finds the widths
// where the child does not fit. Drawing the parent with the child's real markup must make the child as wide as the
// analysis made its tag, and overflow exactly over the widths the analysis reported. As a control, a child whose
// width is a percentage (its min-content is not in its summary) must stay Unknown, never verified.
import {test, expect} from '@playwright/test';
import {analyzeStates, boundary} from '../packages/adapter-core/src/index.mjs';
import {inferSummary} from '../packages/veriss/src/component-summary.mjs';

const pageCSS = '*{margin:0}';
const summarize = component => inferSummary(analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}}), {component: 'Child', css: pageCSS + component.css,
  intrinsic: {min: analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, intrinsic: 'min-content'}), max: analyzeStates(component, {pageCSS, host: {min: 0, max: 1200}, intrinsic: 'max-content'})}});
// wrap: two 150px boxes that wrap (min-content 150px, max-content 300px). grid: three 30px columns, 4px gaps, 5px of
// padding on each side (108px). percent: half its container's width (no min-content in its summary).
const children = {
  wrap: {html: '<div class="c"><i class="a"></i><i class="a"></i></div>', css: '.c{display:flex;flex-wrap:wrap}.a{display:block;width:150px}'},
  grid: {html: '<div class="c"><i></i><i></i><i></i></div>', css: '.c{display:grid;grid-template-columns:repeat(3,30px);gap:4px;padding:0 5px}'},
  percent: {html: '<div class="c"><i class="a"></i></div>', css: '.c{width:50%}.a{display:block;width:150px}'},
};
// The parents: an empty side box that takes what is left, and the child.
const parents = {auto: '.p{display:grid;grid-template-columns:minmax(0,1fr) auto}', flex: '.p{display:flex}.side{flex:1;min-width:0}'};
const viewport = {min: 100, max: 1200};
const boxes = {'.side': {minInlineSize: 0, maxInlineSize: 0}};
const analyse = (child, parent) => analyzeStates({states: [{html: `<div class="p"><div class="side"></div>${boundary('component', 'Child', undefined, [], [], 1)}</div>`, choices: {}}], css: parent},
  {pageCSS, viewport, boxes, summaries: {Child: summarize({states: [{html: child.html, choices: {}}], css: child.css})}});
const num = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };
const inRange = (r, w) => (r.minInclusive ? w >= num(r.minExact) : w > num(r.minExact)) && (r.maxInclusive ? w <= num(r.maxExact) : w < num(r.maxExact));
const width = (size, w) => num(size.coefficient) * w + num(size.constant);

const draw = async (tab, child, parent, w) => {
  await tab.setViewportSize({width: w, height: 400});
  await tab.setContent(`<!doctype html><html lang="en"><head><style>${pageCSS}${child.css}${parent}</style></head><body><div class="p"><div class="side"></div>${child.html}</div></body></html>`);
  return tab.evaluate(() => {
    const p = document.querySelector('.p'), c = document.querySelector('.c');
    return {child: c.getBoundingClientRect().width, overflows: c.getBoundingClientRect().right > p.getBoundingClientRect().right + 0.01};
  });
};

for (const name of ['wrap', 'grid']) for (const [kind, parent] of Object.entries(parents)) test(`${name} in the ${kind} parent: the child's width and where it overflows, as drawn`, async ({page: tab}) => {
  const r = analyse(children[name], parent), report = r.states[0].report;
  expect(report.diagnostics.filter(d => d.severity === 'unknown'), JSON.stringify(report.diagnostics)).toEqual([]);
  const found = report.diagnostics.filter(d => d.severity === 'error');
  expect(found.length).toBeGreaterThan(0);
  for (const w of [100, 107, 108, 109, 149, 150, 151, 200, 299, 300, 301, 600, 1200]) {
    const drawn = await draw(tab, children[name], parent, w);
    const predicted = [...new Set(report.sizes.filter(s => s.box.includes('__child0') && inRange(s.range, w)).map(s => width(s.inlineSize, w)))];
    expect(predicted, `${name} in ${kind}: the child's width at ${w}px`).toEqual([drawn.child]);
    expect(drawn.overflows, `${name} in ${kind}: overflow at ${w}px`).toBe(found.some(d => inRange(d.range, w)));
  }
});

test('control: a child with a percentage width is Unknown in both parents, never verified', async ({page: tab}) => {
  for (const [kind, parent] of Object.entries(parents)) {
    const r = analyse(children.percent, parent);
    expect(r.status, kind).toBe('unknown');
    expect(r.states[0].report.diagnostics.map(d => d.code), kind).toContain('U_LAYOUT_CHILD_SIZE');
  }
  // (Drawn in the flex parent, its 150px box overflows it: the expansion is violated.)
  await draw(tab, children.percent, parents.flex, 200);
  expect(await tab.evaluate(() => document.querySelector('.a').getBoundingClientRect().right > document.querySelector('.c').getBoundingClientRect().right + 0.01)).toBe(true);
});
