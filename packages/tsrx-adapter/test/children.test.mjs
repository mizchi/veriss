import test from 'node:test';
import assert from 'node:assert/strict';
import {expandTsrx, compileTsrx} from '../src/index.mjs';

const isle = {target: 'isle'};
const strip = html => html.replace(/<!--[^>]*-->/g, '');
const htmls = result => result.states.map(s => strip(s.html)).sort();
const codes = result => result.unknowns.map(u => u.code);

test('a component defined in the module is expanded where it is used, its props the values the caller passes', () => {
  const r = expandTsrx(`function Row({ text, wide }: { text: string; wide: boolean }) @{
  <li class={wide ? 'row wide' : 'row'}>{text}</li>
}
export default function List({ wide }: { wide: boolean }) @{
  <ul><Row text="a" wide={wide} /><Row text="b" wide={false} /></ul>
}`, isle);
  assert.deepEqual(r.unknowns, []);
  assert.deepEqual(r.states.map(s => [s.choices.wide, strip(s.html)]).sort(), [
    [false, '<ul><li class="row">a</li><li class="row">b</li></ul>'],
    [true, '<ul><li class="row wide">a</li><li class="row">b</li></ul>'],
  ]);
});

test('a prop the caller does not pass is undefined in the child, and its default applies', () => {
  const r = expandTsrx(`function Tag({ label = 'none', tone }: { label?: string; tone?: 'warn' }) {
  return <b class={tone === 'warn' ? 'tag warn' : 'tag'}>{label}</b>;
}
export default function C() @{ <p><Tag /><Tag label="x" tone="warn" /></p> }`, isle);
  assert.deepEqual(r.unknowns, []);
  assert.deepEqual(htmls(r), ['<p><b class="tag">none</b><b class="tag warn">x</b></p>']);
});

test('a condition in the child on a value not known is a choice of the state, per use of the child', () => {
  const r = expandTsrx(`import { track } from 'isle';
function Counter({ initial }: { initial: number }) @{
  let count = track(initial);
  <span>@if (count.value > 0) { <b class="pos" /> }</span>
}
export default function C({ open }: { open: boolean }) @{
  <div>@if (open) { <i class="open" /> }<Counter initial={1} /><Counter initial={2} /></div>
}`, isle);
  assert.deepEqual(r.unknowns, []);
  // open (2) × the first counter's branch (2) × the second's (2): the two uses are not tied to each other
  assert.equal(r.states.length, 8);
  assert.ok(htmls(r).includes('<div><span><b class="pos"></b></span><span></span></div>'), JSON.stringify(htmls(r)));
  assert.ok(htmls(r).includes('<div><span></span><span><b class="pos"></b></span></div>'), JSON.stringify(htmls(r)));
});

test('a condition the caller passes in is decided with the caller\'s state', () => {
  const r = expandTsrx(`function Badge({ on }: { on: boolean }) @{ <b class={on ? 'on' : 'off'} /> }
export default function C({ user }: { user: string }) @{
  <div>@if (user === 'admin') { <i class="admin" /> }<Badge on={user === 'admin'} /></div>
}`, isle);
  assert.deepEqual(htmls(r), ['<div><b class="off"></b></div>', '<div><i class="admin"></i><b class="on"></b></div>']);
});

test('the child\'s scoped <style> applies to the child\'s elements through the compiler\'s class', () => {
  const source = `function Card({ title }: { title: string }) @{
  <article class="card"><h3 class="name">{title}</h3><style>.name { font-size: 20px; }</style></article>
}
export default function C() @{ <section class="page"><Card title="a" /></section> }`;
  const r = expandTsrx(source, {...isle, file: 'C.tsrx'});
  const scope = /\.name\.(tsrx-[0-9a-z]+)/.exec(compileTsrx(source, {file: 'C.tsrx'}).css)?.[1];
  assert.ok(scope, compileTsrx(source, {file: 'C.tsrx'}).css);
  assert.deepEqual(r.unknowns, []);
  assert.deepEqual(htmls(r), [`<section class="page"><article class="card"><h3 class="name ${scope}">a</h3></article></section>`]);
});

test('a call in a child may change what the caller holds: the caller reads it as not known', () => {
  const r = expandTsrx(`function Adder({ xs }: { xs: string[] }) @{
  const n = xs.push('x');
  <i />
}
export default function C() @{
  const xs = [];
  <ul><Adder xs={xs} />@for (const x of xs) { <li class="row" /> }</ul>
}`, isle);
  assert.ok(htmls(r).some(h => h.includes('<li class="row">')), JSON.stringify(htmls(r)));
});

test('what is not expanded stays Unknown: an imported component, children, recursion, and nesting past the limit', () => {
  const cases = {
    'imported': `import { Card } from './Card.tsrx';\nexport default function C() @{ <div><Card /></div> }`,
    'children passed': `function Box({ children }: { children: any }) @{ <div class="box">{children}</div> }\nexport default function C() @{ <Box><p>x</p></Box> }`,
    'children read': `function Box(props: { children?: any }) { return <div class="box">{props.children}</div>; }\nexport default function C() @{ <Box /> }`,
    'children as a prop': `function Box({ children }: { children: any }) @{ <div class="box">{children}</div> }\nexport default function C() @{ <Box children={<p>x</p>} /> }`,
    'recursion': `function Tree({ depth }: { depth: number }) @{ <ul><Tree depth={depth + 1} /></ul> }\nexport default function C() @{ <Tree depth={0} /> }`,
    'a spread': `function Row({ a }: { a: string }) @{ <i>{a}</i> }\nexport default function C({ p }: { p: { a: string } }) @{ <Row {...p} /> }`,
    'a member component': `export default function C() @{ <UI.Card /> }`,
  };
  for (const [name, source] of Object.entries(cases)) {
    assert.ok(codes(expandTsrx(source, isle)).includes('U_TSRX_CHILD_COMPONENT'), `${name}: ${JSON.stringify(expandTsrx(source, isle).unknowns)}`);
  }
  // a chain deeper than the limit
  const chain = Array.from({length: 12}, (_, i) => `function L${i}() @{ <i>${i < 11 ? `<L${i + 1} />` : 'end'}</i> }`).join('\n');
  const deep = expandTsrx(`${chain}\nexport default function C() @{ <L0 /> }`, isle);
  assert.ok(codes(deep).includes('U_TSRX_CHILD_COMPONENT'), JSON.stringify(deep.unknowns));
  const shallow = expandTsrx(`${chain.split('\n').slice(0, 3).join('\n').replace('<L3 />', 'end')}\nexport default function C() @{ <L0 /> }`, isle);
  assert.deepEqual(shallow.unknowns, []);
  assert.deepEqual(htmls(shallow), ['<i><i><i>end</i></i></i>']);
});
