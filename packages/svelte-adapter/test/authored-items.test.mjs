import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeSvelte, expandSvelte} from '../src/index.mjs';

// items: <min>..<max> on the element around an {#each}: the list holds that many items, and every count in the range is
// checked (in place of the default eachCounts, which leave the other counts assumed). It bounds the template, which CSS
// does not see, so it is read from the element's data-veriss attribute only.
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
// A row of 60px items in a 200px box: three fit, the fourth overflows it.
const row = (attribute = '', css = '') => `<script lang="ts">let { items }: { items: string[] } = $props();</script>
<div class="row"${attribute}>{#each items as item}<i class="i"></i>{/each}</div>
<style>
  .row { display: flex; width: 200px; height: 20px; overflow: hidden; }
  .i { display: block; flex: none; width: 60px; height: 20px; }
  ${css}
</style>`;
const codes = r => [...new Set(r.findings.map(f => f.code))];
const counts = source => [...new Set(expandSvelte(source).states.map(s => s.choices['#each items']))].sort((a, b) => a - b);

test('items: 0..4 checks every count from 0 to 4, so the fourth item that overflows is found', () => {
  const declared = row(' data-veriss="items: 0..4"');
  assert.deepEqual(counts(declared), [0, 1, 2, 3, 4]);
  const r = analyzeSvelte(declared, {pageCSS, viewport});
  assert.equal(r.status, 'violated', JSON.stringify(r.unknowns));
  assert.ok(r.findings.some(f => f.states.some(s => s['#each items'] === 4)), JSON.stringify(r.findings.map(f => [f.code, f.states])));
  assert.ok(r.coverage.assumptions.some(a => /every count from 0 to 4/.test(a)), JSON.stringify(r.coverage.assumptions));
  // The control: without items, the default counts (0, 1, 2) do not reach the overflow, and say so as an assumption.
  const undeclared = analyzeSvelte(row(), {pageCSS, viewport});
  assert.notEqual(undeclared.status, 'violated');
  assert.ok(undeclared.coverage.assumptions.some(a => /checked at 0, 1, 2 items/.test(a)), JSON.stringify(undeclared.coverage.assumptions));
  // Up to 3 the row fits.
  assert.equal(analyzeSvelte(row(' data-veriss="items: 1..3"'), {pageCSS, viewport}).status, 'verified');
});

test('items written where it cannot be read is a syntax error, never dropped', () => {
  // In @veriss: CSS does not see the template.
  const css = analyzeSvelte(row('', '@veriss .row { items: 0..4 }'), {pageCSS, viewport});
  assert.equal(css.status, 'violated');
  assert.ok(css.findings.some(f => f.code === 'E_CONTRACT_SYNTAX' && /items/.test(f.message)), JSON.stringify(css.findings.map(f => f.message)));
  // On an element whose content is not one {#each}.
  const misplaced = analyzeSvelte(`<div class="row" data-veriss="items: 0..4"><span>a</span></div>`, {pageCSS, viewport});
  assert.ok(misplaced.findings.some(f => f.code === 'E_CONTRACT_SYNTAX' && /items/.test(f.message)), JSON.stringify(misplaced.findings.map(f => f.message)));
  assert.equal(misplaced.status, 'violated');
  // A range that is not min..max.
  for (const bad of ['4..2', '-1..2', '0..x']) {
    const r = analyzeSvelte(row(` data-veriss="items: ${bad}"`), {pageCSS, viewport});
    assert.ok(r.findings.some(f => f.code === 'E_CONTRACT_SYNTAX'), bad);
  }
});
