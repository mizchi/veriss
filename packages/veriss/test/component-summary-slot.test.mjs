// ADR-0031 stage 3: where a component renders its children (the slot). On its own, the slot is a box with no size: the
// component is judged on its own boxes and says, as an OBLIGATION, the width its children get. A parent that passes
// children has them checked at that width, slot(a(v)).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {inferSummary, childPlaceholder, slotPlaceholder, checkSlots, checkChildren} from '../src/component-summary.mjs';

const page = '*{margin:0}body{display:block}';
const viewport = {min: 0, max: 1200};
const interval = r => `${r.minInclusive ? '[' : '('}${r.minExact}, ${r.maxExact}${r.maxInclusive ? ']' : ')'}`;
// The frame: a heading and a padded body that renders the children.
const frame = (bodyCSS = '') => {
  const css = `.body{padding:0 8px}${bodyCSS}`, slot = slotPlaceholder(0, 5);
  const report = analyzeHTML(`<html lang="en"><body><section class="frame"><h2 class="t"></h2><div class="body">${slot.html}</div></section></body></html>`,
    {name: 'Frame', css: page + css, viewport, boxes: {'.t': {minInlineSize: 0}, ...slot.boxes}});
  return {report: checkSlots(report, [slot.find(report)]), css: page + css};
};

test('on its own, a block slot is the body\'s content box: an OBLIGATION, and the frame is judged on its own boxes', () => {
  const {report, css} = frame();
  assert.equal(report.status, 'violated'); // the body's 16px of padding below 16px
  const [o] = report.obligations;
  assert.equal(o.code, 'OBLIGATION');
  assert.equal(o.severity, 'info');
  assert.equal(o.line, 5);
  assert.match(o.message, /children/);
  const summary = inferSummary([report], {component: 'Frame', file: 'Frame.tsrx', css});
  assert.deepEqual(summary.host.verified.map(interval), ['[16, 1200]']);
  assert.equal(summary.slots.length, 1);
  const [slot] = summary.slots;
  assert.equal(slot.name, 'children');
  assert.equal(slot.sizedByContent, false);
  // the slot is h - 16 where the frame fits
  assert.ok(slot.inline.some(p => interval(p) === '[16, 1200]' && p.size.coefficient === '1' && p.size.constant === '-16'), JSON.stringify(slot.inline));
});

test('a slot whose width depends on what is passed is U_LAYOUT_SLOT_SIZE (sizedByContent)', () => {
  for (const bodyCSS of ['.body{display:inline-block}', '.body{display:grid}', '.body{display:flex}']) {
    const {report, css} = frame(bodyCSS);
    assert.ok(report.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE'), `${bodyCSS}: ${report.diagnostics.map(d => d.code)}`);
    assert.equal(inferSummary([report], {css}).slots[0]?.sizedByContent, true, bodyCSS);
  }
});

// A parent that puts the frame in a block (a(v) = v) and passes markup of a given width.
const passed = width => {
  const css = `.row{width:${width}px}`;
  return inferSummary([analyzeHTML(`<html lang="en"><body><div class="__content"><div class="row"></div></div></body></html>`, {name: 'Content', css: page + css, viewport})], {component: 'Page children', css: page + css});
};
const parentWith = (content, summary = inferSummary([frame().report], {component: 'Frame', file: 'Frame.tsrx', css: frame().css})) => {
  const slot = childPlaceholder('Frame', 0, 9);
  const report = analyzeHTML(`<html lang="en"><body><main>${slot.html}</main></body></html>`, {name: 'Page', css: page, viewport: {min: 100, max: 1200}, boxes: slot.boxes});
  return checkChildren(report, [{name: 'Frame', summary, content, ...slot.find(report)}]);
};

test('children that do not fit the slot are reported in the parent, with the slot in via', () => {
  const r = parentWith(passed(300));
  const e = r.diagnostics.find(d => d.severity === 'error');
  assert.ok(e, JSON.stringify(r.diagnostics.map(d => d.code)));
  // slot(a(v)) = v - 16 < 300 for v < 316
  assert.equal(interval(e.range), '[100, 316)');
  assert.equal(e.witness.allocated, e.witness.viewport - 16);
  assert.equal(e.via[0].slot.component, 'Frame');
  assert.equal(e.via[0].slot.name, 'children');
  assert.equal(r.status, 'violated');
});

test('children that fit are verified; a content-sized slot is U_LAYOUT_SLOT_SIZE in the parent', () => {
  assert.equal(parentWith(passed(60)).status, 'verified', JSON.stringify(parentWith(passed(60)).diagnostics));
  const grid = frame('.body{display:grid}');
  const r = parentWith(passed(60), inferSummary([grid.report], {component: 'Frame', css: grid.css}));
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE'));
  assert.equal(r.status, 'unknown');
});

test('children passed to a child whose summary has no slot are Unknown, never dropped', () => {
  const {report, css} = frame();
  const summary = {...inferSummary([report], {component: 'Frame', css}), slots: []};
  const r = parentWith(passed(60), summary);
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE' && d.child === 'Frame'), JSON.stringify(r.diagnostics.map(d => d.code)));
  assert.equal(r.status, 'unknown');
});


// A grid whose column does not depend on its items: the children passed take the cell of the box that stands for them,
// and are as wide as it was, as long as they lay out as an item there as they do in block flow.
const fixedGrid = '.body{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}';
const passedStyled = (rootCSS, width = 60) => {
  const css = `.row{width:${width}px}.__content{${rootCSS}}`;
  return inferSummary([analyzeHTML(`<html lang="en"><body><div class="__content"><div class="row"></div></div></body></html>`, {name: 'Content', css: page + css, viewport})], {component: 'Page children', css: page + css});
};

test('a slot in a grid whose column does not depend on its items is the cell\'s width: an OBLIGATION, not U_LAYOUT_SLOT_SIZE', () => {
  const {report, css} = frame(fixedGrid);
  assert.ok(!report.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE'), JSON.stringify(report.diagnostics.map(d => [d.code, d.message])));
  assert.ok(report.obligations.length > 0 && report.obligations.every(o => o.code === 'OBLIGATION'));
  const [slot] = inferSummary([report], {component: 'Frame', css}).slots;
  assert.equal(slot.sizedByContent, false);
  assert.equal(slot.item, 'grid');
  assert.ok(slot.inline.some(p => interval(p) === '[16, 1200]' && p.size.coefficient === '1' && p.size.constant === '-16'), JSON.stringify(slot.inline));
  // The implicit auto column is sized by its items: the children's own width, Unknown as before.
  assert.ok(frame('.body{display:grid}').report.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE'));
});

test('children passed into such a grid are checked at the cell\'s width where their root lays out there as in block flow', () => {
  const grid = frame(fixedGrid), summary = inferSummary([grid.report], {component: 'Frame', css: grid.css});
  assert.equal(parentWith(passedStyled(''), summary).status, 'verified', JSON.stringify(parentWith(passedStyled(''), summary).diagnostics));
  const wide = parentWith(passedStyled('', 300), summary), e = wide.diagnostics.find(d => d.severity === 'error');
  assert.equal(interval(e.range), '[100, 316)');
  // A root that lays out otherwise as a grid item than in block flow: Unknown, naming what differs. (Where its own
  // analysis is Unknown or refuses it, its root is not known: Unknown too.)
  for (const [rootCSS, why] of [
    ['grid-column:2', /grid-column: 2/],
    ['order:1', /order: 1/],
    ['display:inline-block', /display: inline-block/],
    ['margin-left:auto', /margin-left: auto/],
    ['aspect-ratio:2', /aspect-ratio/],
    ['justify-self:center', /not known/],
    ['float:left', /not known/],
    ['position:absolute;width:10px', /not known/],
  ]) {
    const r = parentWith(passedStyled(rootCSS), summary);
    const u = r.diagnostics.find(d => d.code === 'U_LAYOUT_SLOT_SIZE');
    assert.ok(u, `${rootCSS}: ${JSON.stringify(r.diagnostics.map(d => [d.code, d.message]))}`);
    assert.match(u.message, why, rootCSS);
    assert.equal(r.status, 'unknown', rootCSS);
  }
  // The same root in a block slot lays out as it was analysed: not Unknown for that.
  assert.equal(parentWith(passedStyled('margin-left:auto')).status, 'verified');
});
