import test from 'node:test';
import assert from 'node:assert/strict';
import {expandTsrx, analyzeTsrx, compileTsrx} from '../src/index.mjs';
import {lint} from 'veriss-adapter-core';

const isle = {target: 'isle'};
const viewport = {min: 320, max: 1280};
const pageCSS = '*{box-sizing:border-box;margin:0}';
const strip = html => html.replace(/<!--[^>]*-->/g, '');

test('value dialect: an @for item is its value, so a keyed @for reads its fields (placeholders), with no Unknown', () => {
  const {states, unknowns} = expandTsrx(`export default function C({ items }: { items: { id: string; title: string }[] }) @{
  <ul>
    @for (const item of items; key item.id) { <li class="row">{item.title}</li> } @empty { <li class="none">none</li> }
  </ul>
}`, isle);
  assert.deepEqual(unknowns, []);
  assert.deepEqual(states.map(s => strip(s.html)).sort(), ['<ul><li class="none">none</li></ul>', '<ul><li class="row">…</li></ul>', '<ul><li class="row">…</li><li class="row">…</li></ul>']);
  assert.deepEqual(states.map(s => s.choices['#for items']).sort(), [0, 1, 2]);
});

test('value dialect: the index is 0, 1, … so markup that depends on it differs per item', () => {
  const {states, unknowns} = expandTsrx(`export default function C({ items }: { items: string[] }) @{
  <ol>
    @for (const item of items; index i) { <li class={i === 0 ? 'first' : 'rest'}>{i + 1}</li> }
  </ol>
}`, isle);
  assert.deepEqual(unknowns, []);
  assert.ok(states.some(s => s.html === '<ol><li class="first">1</li><li class="rest">2</li></ol>'), JSON.stringify(states.map(s => s.html)));
});

test('value dialect: literal-union and boolean props are enumerated; @if, @else if and @switch take the branch of each value', () => {
  const {states, unknowns} = expandTsrx(`export default function C({ mode, open }: { mode: 'a' | 'b' | 'c'; open: boolean }) @{
  <div>
    @if (open) { <p class="open">o</p> } @else if (mode === 'a') { <p class="a">a</p> } @else { <p class="closed">c</p> }
    @switch (mode) { @case 'a': { <i class="sa" /> } @case 'b': { <i class="sb" /> } @default: { <i class="sd" /> } }
  </div>
}`, isle);
  assert.deepEqual(unknowns, []);
  assert.equal(states.length, 6);
  const of = (mode, open) => strip(states.find(s => s.choices.mode === mode && s.choices.open === open).html);
  assert.equal(of('a', false), '<div><p class="a">a</p><i class="sa"></i></div>');
  assert.equal(of('b', true), '<div><p class="open">o</p><i class="sb"></i></div>');
  assert.equal(of('c', false), '<div><p class="closed">c</p><i class="sd"></i></div>');
});

test('value dialect: a condition on a value not known here is a choice of the state, the same at every place it is tested', () => {
  const {states} = expandTsrx(`export default function C({ user }: { user: string }) @{
  <div>
    @if (user === 'admin') { <p class="admin">a</p> }
    <span class={user === 'admin' ? 'tag-admin' : 'tag'}>x</span>
  </div>
}`, isle);
  assert.deepEqual(states.map(s => strip(s.html)).sort(), ['<div><p class="admin">a</p><span class="tag-admin">x</span></div>', '<div><span class="tag">x</span></div>']);
});

test('value dialect: @try is the body, @pending and @catch, each a state', () => {
  const {states, unknowns} = expandTsrx(`export default function C() @{
  <div>
    @try { <p class="body">b</p> } @pending { <p class="wait">w</p> } @catch (e) { <p class="err">{e.message}</p> }
  </div>
}`, isle);
  assert.deepEqual(unknowns, []);
  for (const c of ['body', 'wait', 'err']) assert.ok(states.some(s => s.html.includes(`class="${c}"`)), c);
});

test('value dialect: the scope classes are the compiler\'s, on the same elements as the solid dialect', () => {
  const source = `export default function C({ open }: { open: boolean }) @{
  <section class="box">
    @if (open) { <p class="text">x</p> }
    <ul><li>y</li></ul>
    <style>.text { width: 700px; } li { color: red; }</style>
  </section>
}`;
  const {scopeClass} = compileTsrx(source, {file: 'C.tsrx'});
  const html = s => s.map(x => strip(x.html)).sort();
  const value = expandTsrx(source, {...isle, file: 'C.tsrx'}).states, solid = expandTsrx(source, {file: 'C.tsrx'}).states;
  assert.ok(value.some(s => s.html.includes(`<p class="text ${scopeClass}">`)), JSON.stringify(value));
  assert.deepEqual(html(value), html(solid));
});

test('value dialect: findings at their .tsrx lines, through analyzeStates', () => {
  const source = `export default function C({ items }: { items: { id: string }[] }) @{
  <ul>
    @for (const item of items; index i; key item.id) {
      <li class={i === 1 ? 'wide' : 'row'}>{item.id}</li>
    }
    <style>.wide { width: 700px; }</style>
  </ul>
}`;
  const errors = lint(analyzeTsrx(source, {...isle, viewport, pageCSS, sourceLines: true}), {file: 'C.tsrx'}).filter(f => f.severity === 'error');
  assert.ok(errors.length && errors.every(f => f.line === 4), JSON.stringify(errors));
  // only the second item is wide: a state with one item has no error
  assert.deepEqual([...new Set(errors.map(f => f.states))], ['items ×2'], JSON.stringify(errors.map(f => f.states)));
});

test('value dialect: what it does not model is Unknown', () => {
  const cases = {
    'child component': [`export default function C() @{ <div><Card /></div> }`, 'U_TSRX_CHILD_COMPONENT'],
    'a spread': [`export default function C({ p }: { p: object }) @{ <div {...p} /> }`, 'U_TSRX_SPREAD'],
    'an expression style': [`export default function C() @{ <div style={{ width: 10 }} /> }`, 'U_TSRX_STYLE'],
    'a class not known': [`export default function C({ c }: { c: string }) @{ <div class={c} /> }`, 'U_TSRX_DYNAMIC_CLASS'],
    'a statement that may change values': [`export default function C({ xs }: { xs: string[] }) @{\n  xs.push('a');\n  <div />\n}`, 'U_TSRX_STATEMENT'],
  };
  for (const [name, [source, code]] of Object.entries(cases)) {
    const {unknowns} = expandTsrx(source, isle);
    assert.ok(unknowns.some(u => u.code === code), `${name}: ${JSON.stringify(unknowns)}`);
  }
  // past maxStates, the rest is Unknown, not dropped silently
  const many = `export default function C({ a, b, c, d, e, f, g }: { a: boolean; b: boolean; c: boolean; d: boolean; e: boolean; f: boolean; g: boolean }) @{ <p class={a ? 'x' : 'y'}>x</p> }`;
  assert.ok(expandTsrx(many, {...isle, maxStates: 64}).unknowns.some(u => u.code === 'U_TSRX_LIMIT'));
});

test('the target, when not given, is what the module imports: isle or react read as values, else the Solid target', () => {
  const body = `export default function C({ items }: { items: { id: string; title: string }[] }) @{\n  <ul>@for (const item of items; key item.id) { <li>{item.title}</li> }</ul>\n}`;
  const keyed = source => expandTsrx(source).unknowns.some(u => u.code === 'U_TSRX_FOR_KEYED_ITEM');
  assert.equal(keyed(`import { track } from 'isle';\n${body}`), false);
  assert.equal(keyed(`import { useState } from 'react';\n${body}`), false);
  assert.equal(keyed(`import { createSignal } from 'solid-js';\n${body}`), true);
  assert.equal(keyed(body), true);
  // the option wins over the imports
  assert.equal(expandTsrx(`import { track } from 'isle';\n${body}`, {target: 'solid'}).unknowns.some(u => u.code === 'U_TSRX_FOR_KEYED_ITEM'), true);
});
