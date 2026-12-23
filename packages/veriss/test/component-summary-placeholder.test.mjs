// ADR-0031: the boxes that stand for a child's root (childPlaceholder) and for the children a component renders
// (slotPlaceholder) are not in the DOM. Author selectors must not style them as if they were: they are custom elements
// no stylesheet names; a rule that still reaches one (*, :not(), structural selectors) with a declaration that may
// change the layout makes it Unknown; selector checks do not count them as the component's elements.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {inferSummary, childPlaceholder, slotPlaceholder, checkSlots, checkChildren} from '../src/component-summary.mjs';

const base = '*{margin:0}body{display:block}';
const viewport = {min: 0, max: 1200};
const interval = r => `${r.minInclusive ? '[' : '('}${r.minExact}, ${r.maxExact}${r.maxInclusive ? ']' : ')'}`;
// A frame of non-div elements: the page's div rules reach only what the analysis put in.
const frame = (page = '') => {
  const css = `${base}${page}.body{padding:0 8px}`, slot = slotPlaceholder(0);
  const report = analyzeHTML(`<html lang="en"><body><section class="frame"><h2 class="t"></h2><section class="body">${slot.html}</section></section></body></html>`,
    {name: 'Frame', css, viewport, boxes: {'.t': {minInlineSize: 0}, ...slot.boxes}});
  return {report: checkSlots(report, [slot.find(report)]), css};
};
const row = inferSummary([analyzeHTML('<html lang="en"><body><section class="row"></section></body></html>', {name: 'Row', css: `${base}.row{padding:0 124px}`, viewport})], {component: 'Row', css: `${base}.row{padding:0 124px}`});
const parent = (page = '') => {
  const child = childPlaceholder('Row', 0, 3);
  const report = analyzeHTML(`<html lang="en"><body><main class="p">${child.html}</main></body></html>`, {name: 'P', css: `${base}${page}`, viewport: {min: 100, max: 1200}, boxes: child.boxes});
  return checkChildren(report, [{name: 'Row', summary: row, ...child.find(report)}]);
};
const codes = r => r.diagnostics.map(d => d.code);

test('the boxes are custom elements, not divs', () => {
  assert.match(childPlaceholder('Row', 0).html, /^<veriss-child /);
  assert.match(slotPlaceholder(0).html, /^<veriss-slot /);
});

test('the page\'s div rules do not change what the slot or the child is checked as', () => {
  const div = 'div{padding:0 100px;margin:0 4px}';
  const plain = frame(), styled = frame(div);
  const summary = r => inferSummary([r.report], {css: r.css});
  assert.deepEqual(summary(styled).host, summary(plain).host);
  assert.deepEqual(summary(styled).slots, summary(plain).slots);
  assert.deepEqual(styled.report.obligations.map(o => o.size), plain.report.obligations.map(o => o.size));
  const a = parent(), b = parent(div);
  assert.deepEqual(codes(b), codes(a));
  assert.deepEqual(b.diagnostics.map(d => interval(d.range)), a.diagnostics.map(d => interval(d.range)));
});

test('a rule that reaches the box with a layout declaration makes it Unknown', () => {
  const slot = frame('.body > *{padding:0 20px}');
  assert.ok(codes(slot.report).includes('U_LAYOUT_SLOT_SIZE'), codes(slot.report).join());
  assert.equal(slot.report.status, 'unknown');
  assert.equal(inferSummary([slot.report], {css: slot.css}).slots[0].sizedByContent, true);
  const child = parent('main > *{margin:0 20px}');
  const u = child.diagnostics.find(d => d.code === 'U_LAYOUT_CHILD_SIZE');
  assert.ok(u, codes(child).join());
  assert.match(u.message, /main > \*/);
  assert.equal(child.status, 'unknown');
  assert.ok(!child.diagnostics.some(d => d.severity === 'error'), 'nothing is judged on a box the CSS styled');
});

test('declarations that do not move the box (zero margins and paddings, box-sizing, colours) are not Unknown', () => {
  const neutral = '*,*::before,*::after{box-sizing:border-box;padding:0}.body > *, main > *{color:red;background:blue;--x:1}';
  const slot = frame(neutral);
  assert.ok(!codes(slot.report).includes('U_LAYOUT_SLOT_SIZE'), codes(slot.report).join());
  assert.ok(slot.report.obligations.length > 0);
  const child = parent(neutral);
  assert.ok(!codes(child).includes('U_LAYOUT_CHILD_SIZE'), codes(child).join());
});

test('selector checks do not count the boxes as the component\'s elements', () => {
  const child = childPlaceholder('Row', 0), slot = slotPlaceholder(1);
  const report = analyzeHTML(`<html lang="en"><body><main class="p">${child.html}<section class="s">${slot.html}</section></main></body></html>`,
    {name: 'P', css: `${base}main > veriss-child{color:red}.s veriss-slot{color:red}`, viewport, boxes: {...child.boxes, ...slot.boxes}, selectors: true});
  const unmatched = report.selectors.warnings.filter(w => w.code === 'W_CSS_SELECTOR_UNMATCHED').map(w => w.selector);
  assert.deepEqual(unmatched.sort(), ['.s veriss-slot', 'main > veriss-child']);
});
