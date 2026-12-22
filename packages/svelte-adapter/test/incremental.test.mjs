// ADR-0032: with a store (veriss-adapter-core's createSourceStore), the .svelte files of the graph are its inputs and
// each child's summary is made once for its component, options and children's summaries, across the files checked
// and across refreshes. A result read through the store is the result of the same check without one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSourceStore } from 'veriss-adapter-core';
import { analyzeSvelte } from '../src/index.mjs';

// App renders Mid and Other; Mid renders Leaf.
const files = {
  'Leaf.svelte': '<div class="leaf">x</div>\n<style>.leaf{width:100px}</style>\n',
  'Mid.svelte': "<script>\nimport Leaf from './Leaf.svelte';\n</script>\n<section class=\"mid\"><Leaf /></section>\n<style>.mid{display:block}</style>\n",
  'Other.svelte': '<p class="other">y</p>\n<style>.other{margin:0}</style>\n',
  'App.svelte': "<script>\nimport Mid from './Mid.svelte';\nimport Other from './Other.svelte';\n</script>\n<main class=\"app\"><Mid /><Other /></main>\n<style>.app{display:block}</style>\n",
};
const setup = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'veriss-svelte-incremental-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  return dir;
};
const options = { pageCSS: '*{box-sizing:border-box;margin:0}', viewport: { min: 320, max: 1280 } };
const check = (dir, name, store) => { const file = path.join(dir, name); return analyzeSvelte(readFileSync(file, 'utf8'), { ...options, file, ...(store ? { store } : {}) }); };
const outcome = result => JSON.stringify({ status: result.status, findings: result.findings, unknowns: result.unknowns, states: result.states?.length });
const summaries = store => store.inc.stats().get('summary') ?? 0;

test('one store makes each component summary once across the files checked, with the results of checks without one', () => {
  const dir = setup(), store = createSourceStore();
  for (const name of ['App.svelte', 'Mid.svelte', 'Leaf.svelte']) assert.equal(outcome(check(dir, name, store)), outcome(check(dir, name)), name);
  assert.equal(summaries(store), 3);
});

test('after a file changes, only its summary and those of the components that render it are made again', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.svelte', store);
  assert.equal(summaries(store), 3);
  writeFileSync(path.join(dir, 'Leaf.svelte'), files['Leaf.svelte'].replace('100px', '2000px'));
  store.refresh();
  const fresh = check(dir, 'App.svelte');
  assert.ok(fresh.findings.some(f => f.code === 'E_LAYOUT_CHILD_HOST'), JSON.stringify(fresh.findings));
  assert.equal(outcome(check(dir, 'App.svelte', store)), outcome(fresh));
  assert.equal(summaries(store), 5);
});

test('a refresh with nothing changed makes nothing again', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.svelte', store);
  store.refresh();
  check(dir, 'App.svelte', store);
  assert.equal(summaries(store), 3);
});

// A child's :global(…) rule is the page's CSS for every other component: its edit is a change of the summaries made with it.
test('after a child\'s :global rule changes, the summaries made with it are made again', () => {
  const dir = setup(), store = createSourceStore();
  const other = '<p class="other">y</p>\n<style>:global(.leaf){padding:0}</style>\n';
  writeFileSync(path.join(dir, 'Other.svelte'), other);
  assert.equal(outcome(check(dir, 'App.svelte', store)), outcome(check(dir, 'App.svelte')));
  writeFileSync(path.join(dir, 'Other.svelte'), other.replace('padding:0', 'padding:0 900px'));
  store.refresh();
  const fresh = check(dir, 'App.svelte');
  assert.notEqual(fresh.status, 'verified');
  assert.equal(outcome(check(dir, 'App.svelte', store)), outcome(fresh));
});
