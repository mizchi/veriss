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

// An async component (isle, ADR 0012 there) awaits in the block of a @try: the value awaited is not known, so the block
// is read with it unknown, beside @pending and @catch. The Solid target refuses await (TSRX2021) and is still refused.
const feed = `import { listPosts } from './feed.server.ts';
export async function Feed() @{
  <section class="feed">
    @try {
      const result = await listPosts({});
      @if (result.ok) {
        <ul class="posts">@for (const post of result.value; key post.id) { <li>{post.title}</li> }</ul>
      } @else { <p class="note">failed</p> }
    } @pending { <p class="note">waiting</p> } @catch (error) { <p class="note">thrown</p> }
    <style>.posts { padding-left: 20px; } .note { color: #444; }</style>
  </section>
}`;

test('value dialect: an async component\'s @try that awaits is its block with the value unknown, @pending and @catch', () => {
  const {states} = expandTsrx(feed, {...isle, component: 'Feed'});
  const html = states.map(s => strip(s.html));
  for (const text of ['waiting', 'thrown', 'failed']) assert.ok(html.some(h => h.includes(text)), text);
  assert.ok(html.some(h => h.includes('<li')), JSON.stringify(html));
  const r = analyzeTsrx(feed, {...isle, component: 'Feed', viewport, pageCSS, assumeText: true});
  assert.ok(!r.findings?.some(f => /TSRX2021|E_ADAPTER_COMPILE/.test(`${f.code} ${f.message}`)), JSON.stringify(r.findings));
  assert.notEqual(r.status, 'violated', JSON.stringify(r.unknowns));
  // Its own CSS is read: the scope classes are on the elements its <style> scopes.
  assert.ok(html.filter(h => h.includes('<ul')).every(h => /<ul class="posts tsrx-/.test(h)), JSON.stringify(html));
  const solid = analyzeTsrx(feed.replace("import { listPosts } from './feed.server.ts';", "import { listPosts } from './feed.server.ts';\nimport { createSignal } from 'solid-js';"), {target: 'solid', component: 'Feed', viewport, pageCSS});
  assert.ok(JSON.stringify(solid).includes('TSRX2021'));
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

const htmls = result => result.states.map(s => strip(s.html)).sort();

test('value dialect: a unary operator is computed as JavaScript does, or the value is not known (~0 is -1, so truthy)', () => {
  const r = expandTsrx(`export default function C() @{ <div>@if (~0) { <p class="wide" /> }</div> }`, isle);
  assert.deepEqual(htmls(r), ['<div><p class="wide"></p></div>']);
  // an operator not computed here is a choice of the state, never a known undefined
  const d = expandTsrx(`export default function C({ o }: { o: { a: string } }) @{ <div>@if (delete o.a) { <p class="wide" /> }</div> }`, isle);
  assert.ok(htmls(d).includes('<div><p class="wide"></p></div>'), JSON.stringify(htmls(d)));
});

test('value dialect: ?? keeps a value that is not nullish and takes the right side only when it is', () => {
  const r = expandTsrx(`export default function C() @{
  const c = null;
  <div class={c ?? 'wide'}><p>{0 ?? 1}</p><i class={'a' ?? 'b'} /></div>
}`, isle);
  assert.deepEqual(r.unknowns, []);
  assert.deepEqual(htmls(r), ['<div class="wide"><p>0</p><i class="a"></i></div>']);
});

test('value dialect: a call in a setup initializer may change what earlier bindings hold, so they are no longer known', () => {
  const r = expandTsrx(`export default function C() @{
  const xs = [];
  const n = xs.push('x');
  <ul>@for (const x of xs) { <li class="row" /> }</ul>
}`, isle);
  // xs holds one item after the push: a state with it must be checked
  assert.ok(htmls(r).includes('<ul><li class="row"></li></ul>'), JSON.stringify(htmls(r)));
  // a let a called function reassigns, likewise
  const l = expandTsrx(`export default function C() @{
  let open = false;
  function show() { open = true; }
  const done = show();
  <div>@if (open) { <p class="open" /> }</div>
}`, isle);
  assert.ok(htmls(l).includes('<div><p class="open"></p></div>'), JSON.stringify(htmls(l)));
  // a call in the markup may change what is rendered after it
  const m = expandTsrx(`export default function C() @{
  const xs = [];
  <ul><li>{xs.push('x')}</li>@for (const x of xs) { <li class="row" /> }</ul>
}`, isle);
  assert.ok(htmls(m).some(h => h.includes('<li class="row">')), JSON.stringify(htmls(m)));
  // a const primitive cannot change: it stays known
  const k = expandTsrx(`export default function C() @{
  const wide = true;
  const n = Math.max(1, 2);
  <div>@if (wide) { <p class="wide" /> }</div>
}`, isle);
  assert.deepEqual(htmls(k), ['<div><p class="wide"></p></div>']);
});

test('value dialect: @switch with no @case that matches and no @default renders nothing there, and keeps the state', () => {
  const r = expandTsrx(`export default function C({ mode }: { mode: 'a' | 'b' }) @{
  <div><b class="before" />@switch (mode) { @case 'a': { <p class="wide" /> } }</div>
}`, isle);
  assert.deepEqual(r.states.map(s => [s.choices.mode, strip(s.html)]).sort(), [['a', '<div><b class="before"></b><p class="wide"></p></div>'], ['b', '<div><b class="before"></b></div>']]);
  // on a value not known here, the state where no case holds is kept too
  const u = expandTsrx(`export default function C({ mode }: { mode: string }) @{
  <div>@switch (mode) { @case 'a': { <p class="a" /> } @case 'b': { <p class="b" /> } }</div>
}`, isle);
  assert.deepEqual(htmls(u), ['<div></div>', '<div><p class="a"></p></div>', '<div><p class="b"></p></div>']);
});

test('value dialect: @default written before a @case is taken only when no @case matches', () => {
  const r = expandTsrx(`export default function C({ mode }: { mode: 'a' | 'b' }) @{
  <div>@switch (mode) { @default: { <p class="fallback" /> } @case 'a': { <p class="wide" /> } }</div>
}`, isle);
  assert.deepEqual(r.states.map(s => [s.choices.mode, strip(s.html)]).sort(), [['a', '<div><p class="wide"></p></div>'], ['b', '<div><p class="fallback"></p></div>']]);
  const u = expandTsrx(`export default function C({ mode }: { mode: string }) @{
  <div>@switch (mode) { @default: { <p class="fallback" /> } @case 'a': { <p class="a" /> } }</div>
}`, isle);
  assert.deepEqual(htmls(u), ['<div><p class="a"></p></div>', '<div><p class="fallback"></p></div>']);
});

test('value dialect: @for over a known array binds each item to its own value', () => {
  const r = expandTsrx(`export default function C() @{
  const xs = [1, 2];
  <ul>@for (const item of xs) { <li class={item === 1 ? 'first' : 'rest'}>{item}</li> }</ul>
}`, isle);
  assert.deepEqual(r.unknowns, []);
  assert.deepEqual(htmls(r), ['<ul><li class="first">1</li><li class="rest">2</li></ul>']);
});

test('value dialect: maxStates stops the expansion while it is generated, and the cut is Unknown', () => {
  const names = Array.from({length: 22}, (_, i) => `p${i}`);
  const props = `export default function C({ ${names.join(', ')} }: { ${names.map(n => `${n}: boolean`).join('; ')} })`;
  let t = performance.now();
  const byProps = expandTsrx(`${props} @{ <p class="x">x</p> }`, {...isle, maxStates: 1});
  assert.ok(performance.now() - t < 2000, `props: ${performance.now() - t}ms`);
  assert.equal(byProps.states.length, 1);
  assert.ok(byProps.unknowns.some(u => u.code === 'U_TSRX_LIMIT'), JSON.stringify(byProps.unknowns));
  // the conditions of the markup, on values not known here, likewise
  const tests = names.map(n => `@if (s === '${n}') { <i class="${n}" /> }`).join(' ');
  t = performance.now();
  const byMarkup = expandTsrx(`export default function C({ s }: { s: string }) @{ <div>${tests.replace(/s === /g, (m, i) => `s${i} === `)}</div> }`, {...isle, maxStates: 4});
  assert.ok(performance.now() - t < 2000, `markup: ${performance.now() - t}ms`);
  assert.ok(byMarkup.states.length <= 4);
  assert.ok(byMarkup.unknowns.some(u => u.code === 'U_TSRX_LIMIT'), JSON.stringify(byMarkup.unknowns));
});

test('value dialect: a default export that names a function declared apart is that component', () => {
  const r = expandTsrx(`function C() @{ <p class="x">x</p> }\nexport default C;`, isle);
  assert.deepEqual(r.unknowns, []);
  assert.deepEqual(htmls(r), ['<p class="x">x</p>']);
});

test('value dialect: an optional array prop is also checked absent, where it may choose other markup than an empty list', () => {
  const {states, unknowns} = expandTsrx(`export default function C({ items }: { items?: string[] }) @{
  <div>
    @if (items === undefined) { <p class="absent">none given</p> } @else {
      <ul>@for (const item of items; index i) { <li>{item}</li> }</ul>
    }
  </div>
}`, isle);
  assert.deepEqual(unknowns, []);
  const htmls = states.map(s => strip(s.html));
  assert.ok(htmls.includes('<div><p class="absent">none given</p></div>'), JSON.stringify(htmls));
  // the lengths are still checked when it is given
  assert.ok(htmls.includes('<div><ul></ul></div>'), JSON.stringify(htmls));
  assert.equal(states.length, 4);
  // a required array prop is never absent
  const required = expandTsrx(`export default function C({ items }: { items: string[] }) @{
  <div>@if (items === undefined) { <p class="absent">x</p> } @else { <ul /> }</div>
}`, isle);
  assert.ok(required.states.every(s => !s.html.includes('absent')), JSON.stringify(required.states.map(s => s.html)));
  // iterating it when it is not given throws in the browser: Unknown, not an empty list
  const unguarded = expandTsrx(`export default function C({ items }: { items?: string[] }) @{
  <ul>@for (const item of items) { <li>{item}</li> }</ul>
}`, isle);
  assert.ok(unguarded.unknowns.some(u => u.code === 'U_TSRX_EXPRESSION' && /not an array/.test(u.message)), JSON.stringify(unguarded.unknowns));
});

test('value dialect: a noshift contract after an awaiting @try compares @pending with the block, and a fixed slot holds it', () => {
  const page = slot => `export async function Feed() @{
  <section>
    <div class="slot">
      @try {
        const posts = await fetch('/posts');
        <div><p class="done">{posts.length} posts</p><p class="done">read now</p></div>
      } @pending { <p class="wait">waiting</p> }
    </div>
    <p class="more" data-veriss="noshift: more">more</p>
    <style>.slot { ${slot} }</style>
  </section>
}`;
  // (With the viewport's heights and a scrollbar profile: the slot's fixed height and its overflow are checked.)
  const check = slot => analyzeTsrx(page(slot), {...isle, component: 'Feed', viewport: {...viewport, height: {min: 480, max: 900}}, pageCSS, assumeText: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  const moved = check('');
  assert.equal(moved.status, 'violated');
  // The block is two lines, @pending one: only they differ.
  const shift = moved.findings.find(d => d.code === 'E_LAYOUT_NOSHIFT');
  assert.match(shift?.message ?? '', /#pending @try at \d+:\d+: true/, JSON.stringify(moved.findings.map(d => d.code)));
  assert.equal(check('block-size: 96px; overflow: auto;').status, 'verified');
});

test('value dialect: an Unknown that is not about boxes (a link\'s contrast) leaves a noshift contract checked', () => {
  const page = slot => `export function Feed({ ready }: { ready: boolean }) @{
  <section>
    <div class="slot">
      @if (ready) { <div><p>12 posts</p><p>read now</p></div> } @else { <p>waiting</p> }
    </div>
    <p class="more" data-veriss="noshift: more"><a href="/posts">All posts</a></p>
    <style>.slot { ${slot} }</style>
  </section>
}`;
  const scrollbars = [{name: 'overlay', inlineSize: 0, blockSize: 0}];
  const check = (slot, more = {scrollbars}) => analyzeTsrx(page(slot), {...isle, component: 'Feed', viewport: {...viewport, height: {min: 480, max: 900}}, pageCSS, assumeText: true, accessibility: true, ...more});
  // Without defaultColors the user agent's link color is not assumed: the contrast stays Unknown, so neither verdict
  // is verified.
  const moved = check('');
  assert.deepEqual(moved.findings.filter(d => d.code === 'E_LAYOUT_NOSHIFT').length, 1, JSON.stringify(moved.unknowns));
  const held = check('block-size: 96px; overflow: auto;');
  assert.equal(held.status, 'unknown');
  assert.ok(held.states.some(s => s.report.diagnostics.some(d => d.code === 'U_A11Y_CONTRAST')));
  assert.deepEqual(held.unknowns.map(u => u.code).filter(c => c === 'U_LAYOUT_NOSHIFT'), []);
  assert.deepEqual(held.findings.filter(d => d.code === 'E_LAYOUT_NOSHIFT'), []);
  // An Unknown about the boxes still leaves it unchecked: without a scrollbar profile the slot's overflow is not known.
  const unsized = check('block-size: 96px; overflow: auto;', {});
  assert.deepEqual(unsized.unknowns.map(u => u.code).filter(c => c === 'U_LAYOUT_NOSHIFT'), ['U_LAYOUT_NOSHIFT']);
});
