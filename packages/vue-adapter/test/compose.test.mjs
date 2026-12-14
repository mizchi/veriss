import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {lint} from 'veriss-adapter-core';
import {analyzeVue} from '../src/index.mjs';

// A child component imported from a .vue file is checked inside its parent: its markup and its scoped CSS take the
// place of the tag, scoped as Vue scopes them (ADR 0022).
const path = name => fileURLToPath(new URL(`../fixtures/compose/${name}`, import.meta.url));
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const check = (name, opts = {}) => {
  const file = path(name), source = readFileSync(file, 'utf8');
  const result = analyzeVue(source, {file, compose: true, pageCSS, viewport, assumeText: true, sourceLines: true, ...opts});
  return {result, out: lint(result, {file, source})};
};
const codes = out => out.filter(f => f.severity !== 'info').map(f => `${f.code}:${f.line}`);

test('a scoped rule of the parent reaches the child\'s root through the class on its tag', () => {
  const {out} = check('List.vue');
  assert.ok(codes(out).includes('E_LAYOUT_ITEM_SIZE:7'), JSON.stringify(out.filter(f => f.severity !== 'info' || /^U_/.test(f.code))));
  assert.ok(!out.some(f => f.code === 'U_VUE_COMPONENT'), 'the child is composed, not left out');
});

test('a scoped rule of the parent does not style the child\'s own elements; a plain <style> does', () => {
  const scoped = check('ScopedTitle.vue'), global = check('GlobalTitle.vue');
  assert.ok(!codes(scoped.out).some(c => c.startsWith('E_LAYOUT_ITEM_SIZE')), JSON.stringify(codes(scoped.out)));
  assert.ok(codes(global.out).some(c => c.startsWith('E_LAYOUT_ITEM_SIZE')), JSON.stringify(codes(global.out)));
});

test('a finding inside the child is reported at the child\'s tag, naming the child\'s file and line', () => {
  const {out} = check('UsesWide.vue');
  const f = out.find(f => f.code === 'E_LAYOUT_ITEM_SIZE');
  assert.ok(f, JSON.stringify(out));
  assert.equal(f.line, 7);
  assert.match(f.message, /WideCard\.vue:3/);
});

test('a child that is not resolved stays Unknown, and a child\'s own Unknowns are the parent\'s', () => {
  const {out} = check('UsesSlot.vue');
  assert.ok(out.some(f => f.code === 'U_VUE_COMPONENT' && /<Missing>/.test(f.message)), JSON.stringify(out));
  assert.ok(!out.some(f => f.code === 'U_VUE_COMPONENT' && /<SlotCard>/.test(f.message)), JSON.stringify(out));
  assert.ok(out.some(f => f.code === 'U_VUE_SLOT' && /SlotCard/.test(f.message)), JSON.stringify(out));
});

test('a component that imports itself is not expanded without end', () => {
  const {out} = check('Loop.vue');
  assert.ok(out.some(f => f.code === 'U_VUE_COMPONENT' && /<Loop>/.test(f.message)), JSON.stringify(out));
});

test('without compose, a child component is left out as before', () => {
  const file = path('List.vue'), source = readFileSync(file, 'utf8');
  assert.ok(analyzeVue(source, {file, pageCSS, viewport, assumeText: true}).unknowns.some(u => u.code === 'U_VUE_COMPONENT'));
});

test('without the file, a child component is left out as before', () => {
  const source = readFileSync(path('List.vue'), 'utf8');
  const result = analyzeVue(source, {pageCSS, viewport, assumeText: true});
  assert.ok(result.unknowns.some(u => u.code === 'U_VUE_COMPONENT'));
});

test('data-noshift compares the parent\'s own states: a child\'s states do not count as the parent moving', () => {
  // The tabs' count is a choice of the child alone (Tabs.#for): the parent has no state that moves the controls.
  assert.ok(!check('HoldStill.vue').out.some(f => f.code === 'E_LAYOUT_NOSHIFT'), 'no shift from the child\'s states');
  // control: a state of the parent's own (open) that moves them is still found, between states that agree on the child
  const shift = check('HoldStillOpen.vue').out.filter(f => f.code === 'E_LAYOUT_NOSHIFT');
  assert.equal(shift.length, 1, JSON.stringify(shift));
  assert.match(shift[0].message, /\{Tabs\.#for o in options: (\d+), open: \w+\} and \{Tabs\.#for o in options: \1, open: \w+\}/);
});

test('an Unknown inside a child is placed at the child\'s tag, with the child\'s file and line', () => {
  const {out} = check('ScopedTitle.vue', {assumeText: false});
  const inside = out.filter(f => /^U_LAYOUT/.test(f.code) && /inside Card\.vue:\d+/.test(f.message));
  assert.ok(inside.length && inside.every(f => f.line === 7), JSON.stringify(out.filter(f => /^U_LAYOUT/.test(f.code))));
});
