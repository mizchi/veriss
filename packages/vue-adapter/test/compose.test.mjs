import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {lint} from 'veriss-adapter-core';
import {analyzeVue, expandVue} from '../src/index.mjs';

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

test('without compose, a child given a class is left out as before (its summary does not stand for it)', () => {
  const file = path('List.vue'), source = readFileSync(file, 'utf8');
  assert.ok(analyzeVue(source, {file, pageCSS, viewport, assumeText: true}).unknowns.some(u => u.code === 'U_VUE_COMPONENT'));
});

test('without the file, a child component is left out as before', () => {
  const source = readFileSync(path('List.vue'), 'utf8');
  const result = analyzeVue(source, {pageCSS, viewport, assumeText: true});
  assert.ok(result.unknowns.some(u => u.code === 'U_VUE_COMPONENT'));
});

test('noshift compares the parent\'s own states: a child\'s states do not count as the parent moving', () => {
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

// Review of #205 (CodeRabbit).

const has = (out, code, re = /./) => out.some(f => f.code === code && re.test(f.message));

test('a child\'s own noshift contract still compares the child\'s own states', () => {
  assert.ok(has(check('UsesChildShift.vue').out, 'E_LAYOUT_NOSHIFT'), 'the child\'s open moves its anchor');
});

test('a child\'s place is found in the markup as analysed (after text runs are wrapped)', () => {
  const {out} = check('UsesWideLead.vue');
  assert.ok(out.some(f => f.code === 'E_LAYOUT_ITEM_SIZE' && /inside WideLead\.vue:4/.test(f.message)), JSON.stringify(out.filter(f => f.severity !== 'info')));
});

test('noshift-on pairs the choices a merged state stands for, with the held ones', () => {
  assert.ok(has(check('NoShiftOn.vue').out, 'E_LAYOUT_NOSHIFT'), 'a moves the anchor through the spacer');
});

test('a child whose scoped style does not compile is not composed', () => {
  const {out} = check('UsesBadStyle.vue');
  assert.ok(has(out, 'U_VUE_COMPONENT', /<BadStyle>/), JSON.stringify(out.filter(f => /^U_VUE/.test(f.code))));
});

test('noshift on a composed child\'s tag is still E_SCOPE_CONTRACT', () => {
  assert.ok(has(check('ContractOnTag.vue').out, 'E_SCOPE_CONTRACT'));
});

test('a class falls through a child whose root is another child, to that child\'s root', () => {
  assert.ok(has(check('UsesWrapper.vue').out, 'E_LAYOUT_ITEM_SIZE'));
});

test('a class on a child with two roots is applied to neither (Unknown)', () => {
  const {out} = check('UsesFrag.vue');
  assert.ok(!has(out, 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(out.filter(f => f.severity !== 'info')));
  assert.ok(has(out, 'U_VUE_FALLTHROUGH', /Frag/));
});

test('a class is not passed to a child with inheritAttrs: false or a class prop', () => {
  assert.ok(!has(check('UsesNoInherit.vue').out, 'E_LAYOUT_ITEM_SIZE'));
});

test('a static attribute falls through to the child\'s root; v-show on the tag is Unknown', () => {
  const {out} = check('UsesId.vue');
  assert.ok(has(out, 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(out.filter(f => f.severity !== 'info')));
  assert.ok(has(out, 'U_VUE_FALLTHROUGH', /v-show/));
});

test('a child\'s contract error is the parent\'s error', () => {
  assert.ok(has(check('UsesBadContract.vue').out, 'E_CONTRACT_SYNTAX'));
});

test('two instances of a child take their choices apart', () => {
  const file = path('TwoToggles.vue');
  const {states} = expandVue(readFileSync(file, 'utf8'), {file, composeChildren: true});
  assert.equal(new Set(states.map(s => s.html)).size, 4);
});

test('a parent state without a stateful child is still compared with one that has it', () => {
  assert.ok(has(check('AbsentChild.vue').out, 'E_LAYOUT_NOSHIFT'));
});

test('a class on a child whose props are not read is Unknown, not passed to its root', () => {
  const {out} = check('UsesOpaque.vue');
  assert.ok(!has(out, 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(out.filter(f => f.severity !== 'info')));
  assert.ok(has(out, 'U_VUE_FALLTHROUGH', /OpaqueProps/), JSON.stringify(out.filter(f => /^U_VUE/.test(f.code))));
});

test('v-bind of an object on a child\'s tag is Unknown (what it passes is not read)', () => {
  assert.ok(has(check('UsesOpaque.vue').out, 'U_VUE_FALLTHROUGH', /v-bind/));
});

// Review of #255 (CodeRabbit): a literal bound to data-veriss is rendered as the attribute, so it declares as one does.
test('a literal bound to data-veriss declares noshift as the attribute does', () => {
  assert.ok(has(check('UsesChildShiftBound.vue').out, 'E_LAYOUT_NOSHIFT'), 'the child\'s open moves its anchor');
  assert.ok(has(check('ContractOnTagBound.vue').out, 'E_SCOPE_CONTRACT'));
});
