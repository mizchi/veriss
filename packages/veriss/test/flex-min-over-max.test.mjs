import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A flex item whose min-width exceeds its max-width: the min wins (CSS 2.1 §10.4), also when §9.7 step 4d–e clamps a
// target that crossed the max. Found by the Lean oracle ('flex max'); browsers agree.
const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const run = css => analyzeHTML('<html lang="en"><body><main class="p"><div class="row"><div class="a"></div><div class="b"></div></div></main></body></html>', {name: 'P', css: `*{box-sizing:border-box;margin:0}html,body{${g}}.p{${g}}.row{display:flex;width:200px;height:40px}${css}`, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}});
const widths = report => ['.a', '.b'].map(box => { const r = report.sizes.find(s => s.box === box && s.rect); return `${r.rect.inlineSize.coefficient}w${r.rect.inlineSize.constant}`; });

test('shrinking: a target above the max is clamped to the min, not the max', () => {
  const r = run('.a{flex:0 1 180px;min-width:0}.b{flex:2 1 190px;min-width:50px;max-width:40px}');
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.map(d => d.message)));
  assert.deepEqual(widths(r), ['0w150', '0w50']);
});

test('growing: a target above the max is clamped to the min, not the max', () => {
  const r = run('.a{flex:1 1 0;min-width:0}.b{flex:1 1 0;min-width:50px;max-width:40px}');
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.map(d => d.message)));
  assert.deepEqual(widths(r), ['0w150', '0w50']);
});

test('inflexible: the hypothetical size is the min', () => {
  const r = run('.a{flex:none;width:30px}.b{flex:none;width:30px;min-width:50px;max-width:40px}');
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.map(d => d.message)));
  assert.deepEqual(widths(r), ['0w30', '0w50']);
});
