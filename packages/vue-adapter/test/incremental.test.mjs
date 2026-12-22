import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSourceStore } from 'veriss-adapter-core';
import { analyzeVue } from '../src/index.mjs';

// App renders Mid and Other; Mid renders Leaf.
const files = {
  'Leaf.vue': '<template><div class="leaf">x</div></template>\n<style scoped>.leaf{width:100px}</style>\n',
  'Mid.vue': "<script setup>\nimport Leaf from './Leaf.vue'\n</script>\n<template><section class=\"mid\"><Leaf /></section></template>\n<style scoped>.mid{display:block}</style>\n",
  'Other.vue': '<template><p class="other">y</p></template>\n<style scoped>.other{margin:0}</style>\n',
  'App.vue': "<script setup>\nimport Mid from './Mid.vue'\nimport Other from './Other.vue'\n</script>\n<template><main class=\"app\"><Mid /><Other /></main></template>\n<style scoped>.app{display:grid}</style>\n",
};
const setup = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'veriss-vue-incremental-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  return dir;
};
const options = { pageCSS: '*{box-sizing:border-box;margin:0}', viewport: { min: 320, max: 1280 } };
const check = (dir, name, store) => { const file = path.join(dir, name); return analyzeVue(readFileSync(file, 'utf8'), { ...options, file, ...(store ? { store } : {}) }); };
// What a check reports (its timing aside).
const outcome = result => JSON.stringify({ status: result.status, findings: result.findings, unknowns: result.unknowns, states: result.states?.length });
const summaries = store => store.inc.stats().get('summary') ?? 0;

test('one store makes each component summary once across the files checked, with the results of checks without one', () => {
  const dir = setup(), store = createSourceStore();
  for (const name of ['App.vue', 'Mid.vue', 'Leaf.vue']) assert.equal(outcome(check(dir, name, store)), outcome(check(dir, name)), name);
  // Leaf, Mid and Other, each once (Mid's check reads Leaf's summary from the store).
  assert.equal(summaries(store), 3);
});

test('after a file changes, only its summary and those of the components that render it are made again', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.vue', store);
  assert.equal(summaries(store), 3);
  writeFileSync(path.join(dir, 'Leaf.vue'), files['Leaf.vue'].replace('100px', '2000px'));
  store.refresh();
  assert.equal(outcome(check(dir, 'App.vue', store)), outcome(check(dir, 'App.vue')));
  // Leaf and Mid again; Other as it was.
  assert.equal(summaries(store), 5);
});

test('a refresh with nothing changed makes nothing again', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.vue', store);
  store.refresh();
  check(dir, 'App.vue', store);
  assert.equal(summaries(store), 3);
});

// The store sees what a result read only through readFile: a direct read of a file would be a change it never sees.
test('the adapter reads files only through readFile', () => {
  const source = readFileSync(new URL('../src/index.mjs', import.meta.url), 'utf8');
  const direct = source.split('\n').map((line, i) => [i + 1, line]).filter(([, line]) => /\b(?:readFileSync|existsSync|statSync|readdirSync)\b/.test(line) && !/^const fsRead = /.test(line));
  assert.deepEqual(direct, []);
});

// A child's summary is made with the entry's plain <style> in its cascade (the page's CSS): an edit of it alone is a
// change of every summary made with it.
test('after the entry\'s plain <style> changes, the summaries made with it are made again', () => {
  const dir = setup(), store = createSourceStore();
  const app = files['App.vue'] + '<style>.other{padding:0}</style>\n';
  writeFileSync(path.join(dir, 'App.vue'), app);
  assert.equal(outcome(check(dir, 'App.vue', store)), outcome(check(dir, 'App.vue')));
  assert.equal(summaries(store), 3);
  writeFileSync(path.join(dir, 'App.vue'), app.replace('.other{padding:0}', '.other{padding:0 900px}'));
  store.refresh();
  const fresh = check(dir, 'App.vue');
  assert.notEqual(fresh.status, 'verified');
  assert.equal(outcome(check(dir, 'App.vue', store)), outcome(fresh));
  // Leaf, Mid and Other again.
  assert.equal(summaries(store), 6);
});

test('after a CSS module a child composes from changes, the summaries made with it are made again', () => {
  const dir = setup(), store = createSourceStore();
  writeFileSync(path.join(dir, 'ring.module.css'), '.ring { width: 100px; }');
  writeFileSync(path.join(dir, 'Other.vue'), '<template><p :class="$style.other">y</p></template>\n<style module>.other { composes: ring from \'./ring.module.css\'; }</style>\n');
  writeFileSync(path.join(dir, 'App.vue'), "<script setup>\nimport Other from './Other.vue'\n</script>\n<template><main class=\"app\"><Other /></main></template>\n");
  assert.equal(outcome(check(dir, 'App.vue', store)), outcome(check(dir, 'App.vue')));
  writeFileSync(path.join(dir, 'ring.module.css'), '.ring { width: 2000px; }');
  store.refresh();
  const fresh = check(dir, 'App.vue');
  assert.equal(fresh.status, 'violated');
  assert.equal(outcome(check(dir, 'App.vue', store)), outcome(fresh));
});

// Leaf's summary is named after the file checked (Mid.vue from App.vue, Leaf.vue from Mid.vue): two summaries, whose
// analyses are the same. The store holds the analyses too: they are made once.
test('one store makes an analysis once for the summaries of one component named from two files', () => {
  const dir = setup(), store = createSourceStore();
  // App.vue above the others: from it, Leaf is c/Leaf.vue.
  mkdirSync(path.join(dir, 'c'));
  for (const name of ['Leaf.vue', 'Mid.vue', 'Other.vue']) writeFileSync(path.join(dir, 'c', name), files[name]);
  writeFileSync(path.join(dir, 'App.vue'), files['App.vue'].replaceAll("'./", "'./c/"));
  const fresh = check(dir, 'c/Mid.vue');
  check(dir, 'App.vue', store);
  const hits = store.analyses.hits;
  assert.equal(outcome(check(dir, 'c/Mid.vue', store)), outcome(fresh));
  assert.ok(store.analyses.hits > hits, `${store.analyses.hits} > ${hits}`);
});

test('a refresh drops the analyses the last check did not use', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 'App.vue', store);
  store.refresh();
  check(dir, 'Leaf.vue', store);
  store.refresh();
  // Leaf.vue's check made no summary: no analysis of the summaries made for App.vue is left.
  assert.equal(store.analyses.results.size, 0);
});
