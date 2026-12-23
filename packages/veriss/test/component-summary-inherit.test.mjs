// ADR-0031: a component's root inherits values from where it is put (font-size, line-height, white-space, direction,
// lang, ...). A summary records the inherited values it was made under, and a parent that gives other values where it
// puts the child (or a slot whose ancestors give other values than the children were analysed with) is Unknown.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {inferSummary, childPlaceholder, slotPlaceholder, checkSlots, checkChildren} from '../src/component-summary.mjs';

const base = '*{margin:0}body{display:block}';
const viewport = {min: 0, max: 1200};
const summaryOf = (html, css, name = 'Row') => inferSummary([analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name, css: base + css, viewport})], {component: name, css: base + css});
const row = summaryOf('<section class="row"></section>', '.row{padding:0 24px}');
const parent = (css, summary = row) => {
  const child = childPlaceholder('Row', 0, 3);
  const report = analyzeHTML(`<html lang="en"><body><main class="p">${child.html}</main></body></html>`, {name: 'P', css: base + css, viewport: {min: 100, max: 1200}, boxes: child.boxes});
  return checkChildren(report, [{name: 'Row', summary, ...child.find(report)}]);
};

test('a summary records the inherited values its root was analysed under, and they are in the fingerprint', () => {
  assert.equal(row.root.inherits['font-size'], 'medium');
  assert.equal(row.root.inherits.lang, 'en');
  const big = summaryOf('<section class="row"></section>', '.row{padding:0 24px}body{font-size:20px}');
  assert.equal(big.root.inherits['font-size'], '20px');
  assert.notEqual(big.fingerprint, row.fingerprint);
});

test('a parent that gives the child other inherited values is U_LAYOUT_CHILD_SIZE, with the difference', () => {
  assert.equal(parent('').status, 'verified', JSON.stringify(parent('').diagnostics));
  for (const css of ['.p{font-size:40px}', '.p{line-height:2}', '.p{white-space:nowrap}', '.p{direction:rtl}', '.p{letter-spacing:2px}']) {
    const r = parent(css);
    const u = r.diagnostics.find(d => d.code === 'U_LAYOUT_CHILD_SIZE');
    assert.ok(u, `${css}: ${r.diagnostics.map(d => d.code)}`);
    assert.match(u.message, new RegExp(css.slice(4, css.indexOf(':'))), css);
    assert.equal(r.status, 'unknown', css);
  }
  // Paint only: not a difference.
  assert.equal(parent('.p{color:red;cursor:pointer}').status, 'verified');
});

test('a slot records the values its ancestors give, and children analysed under others are U_LAYOUT_SLOT_SIZE', () => {
  const slot = slotPlaceholder(0);
  const css = base + '.body{font-size:12px;padding:0 8px}';
  const report = analyzeHTML(`<html lang="en"><body><section class="body">${slot.html}</section></body></html>`, {name: 'Frame', css, viewport, boxes: slot.boxes});
  const frame = inferSummary([checkSlots(report, [slot.find(report)])], {component: 'Frame', css});
  assert.equal(frame.slots[0].inherits['font-size'], '12px');
  const content = page => summaryOf('<i class="x"></i>', `.x{display:block;width:40px}${page}`, 'Children');
  const check = summary => {
    const child = childPlaceholder('Frame', 0, 3);
    const r = analyzeHTML(`<html lang="en"><body><main>${child.html}</main></body></html>`, {name: 'P', css: base, viewport: {min: 100, max: 1200}, boxes: child.boxes});
    return checkChildren(r, [{name: 'Frame', summary: frame, content: summary, ...child.find(r)}]);
  };
  const other = check(content(''));
  assert.ok(other.diagnostics.some(d => d.code === 'U_LAYOUT_SLOT_SIZE' && /font-size/.test(d.message)), JSON.stringify(other.diagnostics.map(d => [d.code, d.message])));
  assert.equal(check(content('body{font-size:12px}')).status, 'verified', JSON.stringify(check(content('body{font-size:12px}')).diagnostics));
});

// list-style-type and list-style-position are read only by a list item's marker: a child with no list item, and no
// child or children of its own that may hold one, is laid out alike under any of them (a <p> in a list styled
// list-style: none). A child that has a list item, or may have one, still is not.
test('the list style a parent gives is a difference only for a child that has, or may have, a list item', () => {
  const placed = (summary, css = '.p{list-style:none inside}') => parent(css, summary);
  assert.equal(placed(row).status, 'verified', JSON.stringify(placed(row).diagnostics));
  for (const [label, summary] of [
    ['an li', summaryOf('<ul class="row"><li>x</li></ul>', '.row{padding:0 24px}')],
    ['display: list-item', summaryOf('<section class="row"><p class="i">x</p></section>', '.row{padding:0 24px}.i{display:list-item}')],
    ['a child of its own', summaryOf(`<section class="row">${childPlaceholder('Item', 0, 1).html}</section>`, '.row{padding:0 24px}')],
    ['the children passed', summaryOf(`<section class="row">${slotPlaceholder(0).html}</section>`, '.row{padding:0 24px}')],
  ]) {
    const r = placed(summary);
    assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_CHILD_SIZE' && /list-style/.test(d.message)), `${label}: ${JSON.stringify(r.diagnostics.map(d => [d.code, d.message]))}`);
  }
  // (other inherited values still are a difference for a child with no list item)
  assert.equal(placed(row, '.p{list-style:none;font-size:40px}').status, 'unknown');
});
