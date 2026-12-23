import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// F49: a :placeholder-shown rule that changes the layout applies until the user types (or only after), a state the
// analysis does not lay out. Like the other such states (:active, :checked, …) it keeps Unknown only the boxes it may
// match, not the whole page. A rule that only hides an absolutely positioned box (the keyboard hint a search field drops
// once something is typed in it) moves no other box: it is waived there.
const page = (css, k = '.k{position:absolute;top:8px;left:180px;width:16px;height:16px}') => analyzeHTML('<html lang="en"><body><header class="h"><div class="s"><input class="q" placeholder="Search" aria-label="Search"><span class="k"></span></div></header><main class="m"></main></body></html>', {
  name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
  css: 'body{margin:0}.h{display:block;height:48px}.s{display:block;position:relative;height:48px}.q{display:block;width:200px;height:32px;padding:0;border:0;font:16px/20px monospace}.m{display:block;height:100px}' + k + css});
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => [d.box, d.message]);

test('a typed-in field that hides an absolutely positioned hint: verified', () => {
  for (const rule of ['.q:not(:placeholder-shown) ~ .k{display:none}', '.q:focus ~ .k, .q:not(:placeholder-shown) ~ .k { display: none; }', '.q:not(:placeholder-shown) ~ .k{display:none!important;color:red}']) {
    const r = page(rule);
    assert.equal(r.status, 'verified', `${rule} ${JSON.stringify(unknowns(r))}`);
  }
});

test('hiding an in-flow box moves the boxes after it: Unknown at that box', () => {
  const r = page('.q:not(:placeholder-shown) ~ .k{display:none}', '.k{display:block;height:16px}');
  assert.equal(r.status, 'unknown');
  assert.deepEqual(unknowns(r).map(([box]) => box), ['.k']);
});

test('any other layout change in the rule: Unknown at the boxes it may match, not page-wide', () => {
  const r = page('.q:not(:placeholder-shown) ~ .k{display:none;width:20px}');
  assert.equal(r.status, 'unknown');
  assert.deepEqual(unknowns(r).map(([box]) => box), ['.k']);
  // The field itself, padded while its placeholder shows.
  const q = page('.q:placeholder-shown{padding-left:8px}');
  assert.deepEqual(unknowns(q).map(([box]) => box), ['.q']);
});

test('a hint shown until the user types is laid out shown', () => {
  const shown = page('.q:not(:placeholder-shown) ~ .k{display:none}');
  assert.ok(shown.sizes.some(s => s.box === '.k' && s.rect), 'the hint is shown before anything is typed');
});

test('a focused field hiding a box after it: waived out of flow, Unknown in flow', () => {
  assert.equal(page('.q:focus ~ .k{display:none}').status, 'verified');
  const r = page('.q:focus ~ .k{display:none}', '.k{display:block;height:16px}');
  assert.deepEqual(unknowns(r).map(([box]) => box), ['.k']);
  // A state that may hold before any interaction (:not(:focus)) is not waived.
  assert.equal(page('.q:not(:focus) ~ .k{display:none}').status, 'unknown');
});

// Found in review (#147): a box the rule hides in the initial state is shown in the state that is not laid out.
test('a box hidden until the user types (a clear button) is Unknown: it is never laid out shown', () => {
  const far = '.k{position:absolute;top:8px;left:1000px;width:16px;height:16px}';
  assert.equal(page('', far).status, 'violated');
  assert.equal(page('.q:placeholder-shown ~ .k{display:none}', far).status, 'unknown');
  // A field with a value: :not(:placeholder-shown) holds from the start, the box shows once the field is cleared.
  const valued = analyzeHTML('<html lang="en"><body><div class="s"><input class="q" placeholder="Search" value="abc" aria-label="Search"><span class="k"></span></div></body></html>', {
    name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
    css: 'body{margin:0}.s{display:block;position:relative;height:48px}.q{display:block;width:200px;height:32px;padding:0;border:0;font:16px/20px monospace}' + far + '.q:not(:placeholder-shown) ~ .k{display:none}'});
  assert.equal(valued.status, 'unknown');
});
