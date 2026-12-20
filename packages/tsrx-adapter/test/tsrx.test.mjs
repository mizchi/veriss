import test from 'node:test';
import assert from 'node:assert/strict';
import {expandTsrx, analyzeTsrx, compileTsrx} from '../src/index.mjs';
import {lint} from 'veriss-adapter-core';

const viewport = {min: 320, max: 1280};
const pageCSS = '*{box-sizing:border-box;margin:0}';
const errors = result => lint(result, {file: 'C.tsrx'}).filter(f => f.severity === 'error');

test('each branch of @if / @else if / @else is a state', () => {
  const {states, unknowns} = expandTsrx(`export default function C({ mode }: { mode: 'a' | 'b' | 'c' }) @{
  <div>
    @if (mode === 'a') { <p class="a">a</p> } @else if (mode === 'b') { <p class="b">b</p> } @else { <p class="c">c</p> }
  </div>
}`);
  assert.deepEqual(unknowns, []);
  for (const c of ['a', 'b', 'c']) assert.ok(states.some(s => s.html.includes(`<p class="${c}"`)), c);
});

test('@for is checked at 0, 1 and 2 items, and @empty is the state with none', () => {
  const {states, unknowns} = expandTsrx(`export default function C({ items }: { items: { id: string }[] }) @{
  <ul>
    @for (const item of items; key item.id) { <li class="row">x</li> } @empty { <li class="none">none</li> }
  </ul>
}`);
  assert.deepEqual(unknowns, []);
  const rows = states.map(s => (s.html.match(/class="row/g) ?? []).length).sort();
  assert.deepEqual([...new Set(rows)], [0, 1, 2]);
  assert.ok(states.every(s => s.html.includes('class="none') === !s.html.includes('class="row')));
});

test('a @for child whose markup depends on its index is Unknown', () => {
  const {unknowns} = expandTsrx(`export default function C({ items }: { items: string[] }) @{
  <ul>
    @for (const item of items; index i) { <li class={i === 0 ? 'first' : 'rest'}>x</li> }
  </ul>
}`);
  assert.ok(unknowns.some(u => /^U_TSRX_/.test(u.code) && /index/.test(u.message)), JSON.stringify(unknowns));
});

test('@switch: each @case and @default is a state', () => {
  const {states, unknowns} = expandTsrx(`export default function C({ mode }: { mode: 'a' | 'b' | 'c' }) @{
  <div>
    @switch (mode) { @case 'a': { <p class="a">a</p> } @case 'b': { <p class="b">b</p> } @default: { <p class="d">d</p> } }
  </div>
}`);
  assert.deepEqual(unknowns, []);
  for (const c of ['a', 'b', 'd']) assert.ok(states.some(s => s.html.includes(`<p class="${c}"`)), c);
});

test('@try: the body and @pending are states; a @catch that binds the error is Unknown, not left out', () => {
  const {states, unknowns} = expandTsrx(`export default function C() @{
  <div>
    @try { <p class="body">b</p> } @pending { <p class="wait">w</p> } @catch (e) { <p class="err">e</p> }
  </div>
}`);
  for (const c of ['body', 'wait']) assert.ok(states.some(s => s.html.includes(`<p class="${c}"`)), c);
  assert.ok(unknowns.some(u => /^U_TSRX_/.test(u.code) && /Errored|catch/.test(u.message)), JSON.stringify(unknowns));
});

test('a literal-union prop is a state per value', () => {
  const {states} = expandTsrx(`export default function C({ size }: { size: 'sm' | 'lg' }) @{
  <div class={size === 'sm' ? 'small' : 'large'}>x</div>
}`);
  assert.deepEqual(states.map(s => /class="(\w+)"/.exec(s.html)[1]).sort(), ['large', 'small']);
});

test('a scoped <style> applies to its siblings and below, through the class TSRX adds, and not to the element that holds it', () => {
  const source = `export default function C() @{
  <section class="box">
    <p class="text">x</p>
    <style>.box { width: 900px; } .text { width: 700px; }</style>
  </section>
}`;
  const {css, scopeClass} = compileTsrx(source, {file: 'C.tsrx'});
  assert.match(scopeClass, /^tsrx-[0-9a-f]+$/);
  // (the class is a hash of the file name and the CSS: the same file and CSS give the same class)
  const {states} = expandTsrx(source, {file: 'C.tsrx'});
  assert.match(states[0].html, new RegExp(`<p class="text ${scopeClass}"`));
  assert.match(states[0].html, /<section class="box"/);
  // .box is the holder's own class: TSRX leaves that rule out (it is unused in the scope), so only the paragraph is 700px
  assert.match(css, new RegExp(`\\.text\\.${scopeClass}`));
  const result = analyzeTsrx(source, {viewport, pageCSS});
  const found = errors(result);
  assert.ok(found.some(f => f.code === 'E_LAYOUT_ITEM_SIZE' && /\.text/.test(f.message)), JSON.stringify(found));
  assert.ok(!found.some(f => /900px/.test(f.message)), JSON.stringify(found));
});

test('a finding is at its line in the .tsrx source, not in the compiled module', () => {
  const source = `export default function C({ wide }: { wide: boolean }) @{
  <section>
    @if (wide) {
      <div class="wide">x</div>
    }
    <style>.wide { width: 700px; }</style>
  </section>
}`;
  const found = errors(analyzeTsrx(source, {viewport, pageCSS, sourceLines: true}));
  assert.ok(found.length && found.every(f => f.line === 4), JSON.stringify(found));
});

test('data-veriss is read as veriss reads it, and a retired attribute is reported at its line', () => {
  const source = `export default function C() @{
  <div>
    <p data-veriss="max-length: 12">{'hello'}</p>
    <p data-text-max-length="12">x</p>
  </div>
}`;
  const found = errors(analyzeTsrx(source, {viewport, pageCSS, sourceLines: true}));
  assert.ok(found.some(f => f.code === 'E_CONTRACT_SYNTAX' && f.line === 4 && /data-veriss/.test(f.message)), JSON.stringify(found));
  assert.ok(!found.some(f => f.line === 3), JSON.stringify(found));
});

test('the component: the default export, else the only exported one, else the option; several without the option is Unknown', () => {
  assert.equal(expandTsrx(`export function A() @{ <p class="a">a</p> }`).states[0].html, '<p class="a">a</p>');
  const two = `export function A() @{ <p class="a">a</p> }\nexport function B() @{ <p class="b">b</p> }`;
  assert.equal(expandTsrx(two, {component: 'B'}).states[0].html, '<p class="b">b</p>');
  const {states, unknowns} = expandTsrx(two);
  assert.equal(states.length, 0);
  assert.ok(unknowns.some(u => u.code === 'U_TSRX_COMPONENT' && /A, B/.test(u.message)), JSON.stringify(unknowns));
});

test('a target that is not read (ripple) is Unknown, never a pass', () => {
  const result = analyzeTsrx(`export default function C() @{ <p>x</p> }`, {target: 'ripple', viewport});
  assert.equal(result.status, 'unknown');
  assert.ok(result.unknowns.some(u => u.code === 'U_TSRX_TARGET'), JSON.stringify(result.unknowns));
});

test('a source that does not compile is a compile error at its line', () => {
  const result = analyzeTsrx(`export default function C() @{\n  <div>\n    @if (x { <p/> }\n  </div>\n}`, {viewport});
  assert.equal(result.compileErrors?.length, 1, JSON.stringify(result));
  assert.equal(result.compileErrors[0].line, 3);
});

test('a TSRX rule the source breaks is a compile error at its line, with the TSRX code', () => {
  const result = analyzeTsrx(`export default function C() @{\n  <p>x</p>\n  <p>y</p>\n}`, {viewport});
  assert.equal(result.compileErrors?.length, 1, JSON.stringify(result));
  assert.match(result.compileErrors[0].code, /^TSRX\d+$/);
  assert.ok(result.compileErrors[0].line >= 2, JSON.stringify(result.compileErrors));
});

test('a keyed @for whose markup reads the item is Unknown with the Solid target: it renders the item as an accessor', () => {
  const read = expandTsrx(`export default function C({ items }: { items: { id: string; title: string }[] }) @{
  <ul>
    @for (const item of items; key item.id) { <li>{item.title}</li> }
  </ul>
}`);
  assert.ok(read.unknowns.some(u => u.code === 'U_TSRX_FOR_KEYED_ITEM' && /line 3/.test(u.message)), JSON.stringify(read.unknowns));
  // without a key, or with a key and markup that does not read the item (a handler may), nothing is Unknown
  for (const body of ['@for (const item of items) { <li>{item.title}</li> }', '@for (const item of items; key item.id) { <li onClick={() => item.id}>x</li> }']) {
    const {unknowns} = expandTsrx(`export default function C({ items }: { items: { id: string; title: string }[] }) @{\n  <ul>${body}</ul>\n}`);
    assert.deepEqual(unknowns, [], body);
  }
});

test('the scope class does not depend on the directory the file is in, and a state names the list as the source does', () => {
  const source = `export default function C({ plans }: { plans: string[] }) @{\n  <ul>\n    @for (const plan of plans) { <li class="p">x</li> }\n    <style>.p { color: red; }</style>\n  </ul>\n}`;
  const a = expandTsrx(source, {file: '/a/C.tsrx'}), b = expandTsrx(source, {file: '/b/c/C.tsrx'});
  assert.equal(a.states[0].html, b.states[0].html);
  assert.ok(a.states.some(s => '#for plans' in s.choices), JSON.stringify(a.states.map(s => s.choices)));
});

const itemsProp = '{ items }: { items: { id: string; title: string }[] }';
const gapCodes = (body, options) => expandTsrx(`export default function C(${itemsProp}) @{\n  <ul>${body}</ul>\n}`, options).unknowns.map(u => u.code);

test('an @for with an index and no key whose markup reads the item is Unknown with the Solid target: it is an accessor there too', () => {
  // measured with @tsrx/solid 0.4.21 on solid-js 2.0.6: <For keyed={false}> renders {item.title} empty, i as the number
  assert.ok(gapCodes('@for (const item of items; index i) { <li>{item.title}</li> }').includes('U_TSRX_FOR_INDEXED_ITEM'));
  // the index is the number (what its markup depends on is veriss-solid's own Unknown, not this one)
  assert.ok(!gapCodes('@for (const item of items; index i) { <li class={i === 0 ? "a" : "b"}>x</li> }').includes('U_TSRX_FOR_INDEXED_ITEM'));
  assert.deepEqual(gapCodes('@for (const item of items) { <li>{item.title}</li> }'), []);
  // a destructured item renders (the target reads it through a memo; measured with { title }), but other patterns are
  // not measured: any destructuring is still taken as a read, Unknown rather than a pass
  assert.ok(gapCodes('@for (const { title } of items; index i) { <li>{title}</li> }').includes('U_TSRX_FOR_INDEXED_ITEM'));
});

test('a keyed @for whose markup reads the index is Unknown with the Solid target: the index is an accessor too', () => {
  // measured on solid-js 2.0.6: i === 0 is false for every item
  assert.ok(gapCodes('@for (const item of items; index i; key item.id) { <li class={i === 0 ? "a" : "b"}>x</li> }').includes('U_TSRX_FOR_KEYED_ITEM'));
});

test('the Solid target gaps are those of the component checked, not of others in the module', () => {
  const source = `export function A() @{ <p class="a">a</p> }
export function B(${itemsProp}) @{
  <ul>@for (const item of items; key item.id) { <li>{item.title}</li> }</ul>
}`;
  assert.deepEqual(expandTsrx(source, {component: 'A'}).unknowns, []);
  assert.equal(analyzeTsrx(source, {component: 'A', viewport, pageCSS}).unknowns.length, 0);
  assert.ok(expandTsrx(source, {component: 'B'}).unknowns.some(u => u.code === 'U_TSRX_FOR_KEYED_ITEM'));
});

test('text that spells the @for helper is kept as written; only the compiler\'s calls are unwrapped', () => {
  const {states} = expandTsrx(`export default function C() @{ <p class="t">__for_items(x)</p> }`);
  assert.ok(states.every(s => s.html.includes('__for_items(x)')), JSON.stringify(states.map(s => s.html)));
});

test('a default export that names a function declared apart is that component in the Solid target too', () => {
  const r = expandTsrx(`function C() @{ <p class="x">x</p> }\nexport default C;`);
  assert.deepEqual(r.unknowns, []);
  assert.ok(r.states.some(s => s.html.includes('class="x"')), JSON.stringify(r.states));
});
