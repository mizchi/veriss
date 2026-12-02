import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkControls} from '../examples/browser/press/check.mjs';

const controls = readFileSync(new URL('../examples/browser/press/PrintAction.svelte', import.meta.url), 'utf8');
test('the print action fits in both Svelte states across the control column width contract', () => {
  const report = checkControls(controls);
  assert.equal(report.status, 'verified');
  assert.deepEqual(report.states.map(s => s.choices.saved).sort(), [false, true]);
});
test('a wide replacement print action supplies a counterexample', () => {
  const broken = controls.replace('width: 100%', 'width: 700px');
  assert.notEqual(broken, controls);
  const report = checkControls(broken);
  assert.equal(report.status, 'violated');
  for (const state of report.states) {
    const error = state.report.diagnostics.find(d => d.code === 'E_LAYOUT_ITEM_SIZE');
    assert.ok(error.witness.available < error.witness.required);
    assert.deepEqual([error.range.min, error.range.max, error.range.maxInclusive], [240, 700, false]);
  }
});
