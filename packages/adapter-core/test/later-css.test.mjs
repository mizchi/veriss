// laterCSS: CSS of the page loaded after the component's (a module evaluated after it). It is in the cascade after the
// component's CSS, so it wins a tie as in the browser, and it is the page's, not the component's: its selectors are not
// the component's to report.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeStates} from '../src/index.mjs';

const pageCSS = '*{margin:0;box-sizing:border-box}';
const viewport = {min: 320, max: 800};
const run = laterCSS => analyzeStates({states: [{html: '<div class="a">x</div>', choices: {}}], css: '.a { width: 100px; }', scope: {mode: 'global', owned: ['a']}},
  {pageCSS, viewport, assumeText: true, selectors: true, ...(laterCSS ? {laterCSS} : {})});
const codes = r => [...r.findings.map(f => f.code), ...(r.selectors?.warnings ?? []).map(w => w.code)];

test('a rule of the page loaded after the component wins a tie with its rule', () => {
  assert.ok(run('.a { width: 2000px; }').findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'));
  // (the control: before the component's CSS, the same rule loses)
  assert.ok(!analyzeStates({states: [{html: '<div class="a">x</div>', choices: {}}], css: '.a { width: 100px; }', scope: {mode: 'global', owned: ['a']}},
    {pageCSS: `${pageCSS}\n.a { width: 2000px; }`, viewport, assumeText: true}).findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'));
});

test('the page\'s rules loaded after the component are not the component\'s: not reported as its selectors', () => {
  const r = run('.elsewhere { color: red; }\nli { color: blue; }');
  assert.deepEqual(codes(r).filter(c => /^(E_SCOPE_|W_CSS_SELECTOR_)/.test(c)), [], JSON.stringify(codes(r)));
  // (the control: written as the component's, they are)
  const own = analyzeStates({states: [{html: '<div class="a">x</div>', choices: {}}], css: '.a { width: 100px; }\n.elsewhere { color: red; }\nli { color: blue; }', scope: {mode: 'global', owned: ['a']}},
    {pageCSS, viewport, assumeText: true, selectors: true});
  assert.ok(codes(own).includes('E_SCOPE_GLOBAL'), JSON.stringify(codes(own)));
});

// A node's own options (summarizeGraph's nodeOptions, where the CSS around it differs from one component to another)
// are its summary's: one whose laterCSS changed is made again in a store, one whose did not is read from it.
test('a node\'s own options key its summary in a store', async () => {
  const { createSourceStore, summarizeGraph } = await import('../src/index.mjs');
  const files = { '/p': 'P', '/c': 'C' }, store = createSourceStore({ load: f => files[f] ?? null });
  const nodeOf = file => file === '/p' ? { tags: new Map([['C', { file: '/c', name: 'default' }]]), source: store.read('/p') } : { tags: new Map(), source: store.read('/c') };
  const analyze = (_f, _name, more) => analyzeStates({states: [{html: '<div class="a">x</div>', choices: {}}], css: '.a { width: 100px; }', scope: {mode: 'global', owned: ['a']}}, {assumeText: true, ...more});
  const check = laterCSS => summarizeGraph({ entry: { file: '/p', name: 'default' }, nodeOf, analyze, options: { pageCSS, viewport }, store, nodeOptions: () => ({ laterCSS }) });
  const made = () => store.inc.stats().get('summary') ?? 0;
  check('.x { color: red; }');
  check('.x { color: red; }');
  assert.equal(made(), 1);
  check('.a { width: 2000px; }');
  assert.equal(made(), 2);
});
