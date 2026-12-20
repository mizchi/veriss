import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {expandSolid, solidVersion} from 'veriss-solid';
import {renderSolid2} from './ssr.mjs';
import { fileURLToPath } from 'node:url';

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
// A state's choices as the props that render it: a condition on props.x is x; a list's item count is that many items.
// A state with a boundary's fallback (#pending, #error) is not rendered by a synchronous server render: none.
const propsOf = choices => Object.entries(choices).some(([k, v]) => /^#(?:pending|error) /.test(k) && v) ? null
  : Object.fromEntries(Object.entries(choices).filter(([k]) => !/^#(?:pending|error) /.test(k)).map(([k, v]) => k.startsWith('#for ') ? [k.slice(5).replace(/^props\./, ''), Array.from({length: v}, () => '…')] : [k.replace(/^props\./, ''), v]));
// The markup without what is not DOM (boundary comments, hydration keys), classes as a sorted set and style declarations
// normalized, attributes in any order.
const shape = html => html.replace(/<!--[^>]*-->/g, '').replace(/ _hk=\S+/g, '').replace(/ class="([^"]*)"/g, (m, c) => ` class="${c.split(/\s+/).filter(Boolean).sort().join(' ')}"`)
  .replace(/ style="([^"]*)"/g, (m, s) => ` style="${s.split(';').map(d => d.replace(/\s+/g, '')).filter(Boolean).join(';')}"`).replace(/>\s+</g, '><').replace(/\s+/g, ' ').trim()
  .replace(/<([a-z][\w-]*)((?:\s[^\s=>]+(?:="[^"]*")?)*)>/g, (m, tag, attrs) => `<${tag}${(attrs.match(/\s[^\s=>]+(?:="[^"]*")?/g) ?? []).map(a => a.replace(/^(\s[^=]+)/, n => n.toLowerCase()).replace(/=""$/, '')).sort().join('')}>`);

test('every state of a Solid 2.0 component has the markup Solid 2.0 renders for those props', async () => {
  const source = fixture('Panel.tsx');
  const {states, unknowns} = expandSolid(source, {solid: 2});
  assert.deepEqual(unknowns, []);
  let rendered = 0;
  for (const s of states) {
    const props = propsOf(s.choices);
    if (!props) continue;
    rendered++;
    assert.equal(shape(s.html), shape(await renderSolid2(source, props)), JSON.stringify(s.choices));
  }
  assert.ok(rendered >= 12, String(rendered));
  // the boundaries' fallbacks are states of their own
  for (const cls of ['wait', 'error']) assert.ok(states.some(s => s.html.includes(`class="${cls}"`)), cls);
});

test('Solid 2.0 writes an attribute given true as present and empty, and leaves out one given false, null or undefined', async () => {
  const attrs = ['aria-hidden={false}', 'aria-hidden={true}', 'aria-hidden="false"', 'data-x={false}', 'data-x={true}', 'data-x={0}', 'hidden={false}', 'hidden={true}',
    'title={null}', 'title={undefined}', 'title=""', 'tabIndex={0}', 'checked={true}', 'disabled={false}', 'prop:value="v"', 'onClick={() => 1}',
    'style={{ "font-size": 12, color: null }}', 'class={false}', 'class={["a", true, false, null, ["b c"], { d: true, e: false }]}'];
  for (const a of attrs) {
    const source = `export default function C() { return <input ${a} />; }`;
    const {states, unknowns} = expandSolid(source, {solid: 2});
    assert.deepEqual(unknowns, [], a);
    assert.equal(shape(states[0].html), shape(await renderSolid2(source)), a);
  }
});

test('in Solid 2.0 an aria- attribute given a condition is present and empty or absent, not "true" or "false"', async () => {
  const source = `export default function C(props) { return <button aria-expanded={props.open === true} />; }`;
  const {states} = expandSolid(source, {solid: 2});
  assert.deepEqual(states.map(s => shape(s.html)).sort(), ['<button aria-expanded></button>', '<button></button>']);
  for (const open of [true, false]) assert.ok(states.map(s => shape(s.html)).includes(shape(await renderSolid2(source, {open}))));
  // (Solid 1.x writes the value)
  assert.deepEqual(expandSolid(source, {solid: 1}).states.map(s => s.html).sort(), ['<button aria-expanded="false"></button>', '<button aria-expanded="true"></button>']);
});

test('Solid 1.x APIs that 2.0 removed are Unknown in a 2.0 component, not read as 1.x reads them', async () => {
  const cases = {
    'classList={{ a: true }}': /classList/, 'className="a"': /className/, 'htmlFor="x"': /htmlFor/,
    'attr:title="t"': /attr:title/, 'bool:hidden={true}': /bool:hidden/, 'use:tooltip={1}': /use:tooltip/,
  };
  for (const [a, re] of Object.entries(cases)) {
    const {unknowns} = expandSolid(`export default function C() { return <div ${a} />; }`, {solid: 2});
    assert.ok(unknowns.some(u => u.code === 'U_SOLID_REMOVED_API' && re.test(u.message)), `${a}: ${JSON.stringify(unknowns)}`);
    // what 2.0 renders is not what 1.x would: the attribute of that very name
    const html = await renderSolid2(`export default function C() { return <div ${a} />; }`);
    assert.match(html, new RegExp(` ${a.split('=')[0]}`), html);
  }
  const {unknowns} = expandSolid(`import { Index } from 'solid-js';\nexport default function C(props) { return <ul><Index each={props.xs}>{(x) => <li />}</Index></ul>; }`, {solid: 2});
  assert.ok(unknowns.some(u => u.code === 'U_SOLID_REMOVED_API' && /Index/.test(u.message)), JSON.stringify(unknowns));
  // the same in a 1.x component are 1.x's
  assert.deepEqual(expandSolid(`export default function C() { return <div classList={{ a: true }} className="b" />; }`, {solid: 1}).states.map(s => s.html), ['<div class="a b"></div>']);
});

test('a class name in more than one place of a 2.0 class value is Unknown (a later object overrides an earlier key)', () => {
  const {unknowns} = expandSolid(`export default function C(props) { return <div class={['a', { a: props.off }]} />; }`, {solid: 2});
  assert.ok(unknowns.some(u => u.code === 'U_SOLID_DYNAMIC_CLASS' && /more than one place/.test(u.message)), JSON.stringify(unknowns));
});

test('the Solid version: the option, else @solidjs/web imported, else the solid-js the file resolves, else 1', () => {
  const here = fileURLToPath(new URL('../fixtures/Panel.tsx', import.meta.url));
  assert.equal(solidVersion('', {solid: 1, file: here}), 1);
  assert.equal(solidVersion(`import { Portal } from '@solidjs/web';`), 2);
  assert.equal(solidVersion('', {file: here}), 2);
  assert.equal(solidVersion(''), 1);
  assert.throws(() => solidVersion('', {solid: 3}), /1 or 2/);
});

test('a bin shim\'s NODE_PATH (the hoisted packages, where solid-js 2 is) does not make a 1.x component 2.0', () => {
  // examples/solid has no solid-js of its own; the workspace's hoisted packages have this example's 2.0
  const file = fileURLToPath(new URL('../../solid/src/fixed/Banner.tsx', import.meta.url));
  const hoisted = fileURLToPath(new URL('../../../node_modules/.pnpm/node_modules', import.meta.url));
  const script = `import('veriss-solid').then(m => console.log(m.solidVersion('', {file: ${JSON.stringify(file)}})))`;
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', script], {cwd: fileURLToPath(new URL('..', import.meta.url)), env: {...process.env, NODE_PATH: hoisted}, encoding: 'utf8'}).trim(), '1');
});

test('a class named twice through any form a 2.0 class value takes is Unknown (a template literal, a condition)', () => {
  for (const value of ['[`a`, { a: false }]', "[props.on ? 'a' : 'b', { a: props.x }]"]) {
    const {unknowns} = expandSolid(`export default function C(props) { return <div class={${value}} />; }`, {solid: 2});
    assert.ok(unknowns.some(u => u.code === 'U_SOLID_DYNAMIC_CLASS'), `${value}: ${JSON.stringify(unknowns)}`);
  }
});

test('in Solid 2.0 a boolean condition leaves any attribute out when false, and a prop value may leave it out', async () => {
  const source = `export default function C(props) { return <div title={props.open === true} aria-expanded={props.open} />; }`;
  const {states} = expandSolid(source, {solid: 2});
  for (const open of [true, false]) {
    const real = shape(await renderSolid2(source, {open}));
    assert.ok(states.some(s => shape(s.html).replace(/="dynamic"/g, '') === real), `${open}: ${real} in ${states.map(s => s.html)}`);
  }
});

test('two Loading boundaries on one line are independent states', () => {
  const {states} = expandSolid(`import { Loading } from 'solid-js';\nexport default function C() { return <p><Loading fallback={<b />}><i /></Loading><Loading fallback={<s />}><u /></Loading></p>; }`, {solid: 2});
  assert.equal(states.length, 4, states.map(s => s.html).join(' '));
});

test('<Reveal collapsed> hides fallbacks after the first: Unknown', () => {
  const {unknowns} = expandSolid(`import { Reveal, Loading } from 'solid-js';\nexport default function C() { return <Reveal collapsed><Loading fallback={<b />}><i /></Loading></Reveal>; }`, {solid: 2});
  assert.ok(unknowns.some(u => /Reveal/.test(u.message)), JSON.stringify(unknowns));
});

test('a Repeat child that reads its index anywhere but as text is Unknown; as text, it is the same each time', async () => {
  const {unknowns} = expandSolid(`import { Repeat } from 'solid-js';\nexport default function C() { return <p><Repeat count={2}>{(i) => i === 0 ? <b /> : <span />}</Repeat></p>; }`, {solid: 2});
  assert.ok(unknowns.some(u => /Repeat/.test(u.message)), JSON.stringify(unknowns));
  const source = `import { Repeat } from 'solid-js';\nexport default function C() { return <p><Repeat count={2}>{(i) => <i>{i}</i>}</Repeat></p>; }`;
  const out = expandSolid(source, {solid: 2});
  assert.deepEqual(out.unknowns, []);
  assert.equal(shape(out.states[0].html).replace(/…/g, 'n'), shape(await renderSolid2(source)).replace(/\d/g, 'n'));
});

test('an @solidjs/web import in a comment or a string does not make a component 2.0', () => {
  assert.equal(solidVersion(`// import { Portal } from '@solidjs/web';\nconst s = "import x from '@solidjs/web'";`), 1);
  assert.equal(solidVersion(`/* note */ import { Portal } from '@solidjs/web';`), 2);
});

test('a For child that reads its index anywhere but as text is Unknown: the items cannot all take its branch', () => {
  for (const [solid, body] of [[2, '(x, i) => i() === 0 ? <b /> : <i />'], [2, '(x, i) => <li class={i() ? "a" : "b"} />'], [1, '(x, i) => i() === 0 ? <b /> : <i />']]) {
    const {unknowns} = expandSolid(`import { For } from 'solid-js';\nexport default function C(props) { return <ul><For each={props.xs}>{${body}}</For></ul>; }`, {solid});
    assert.ok(unknowns.some(u => /<For>.*index/.test(u.message)), `${body}: ${JSON.stringify(unknowns)}`);
  }
  const {unknowns} = expandSolid(`import { For } from 'solid-js';\nexport default function C(props) { return <ul><For each={props.xs}>{(x, i) => <li>{i()}{i}</li>}</For></ul>; }`, {solid: 2});
  assert.deepEqual(unknowns, []);
});

test('Solid 2.0 writes class, empty or not, for any class value but a literal false', async () => {
  const cases = [['class={false}', {}], ['class={undefined}', {}], ['class={null}', {}], ['class=""', {}], ['class={[]}', {}], ['class={{ a: props.on }}', {on: false}], ['class={props.on ? "a" : null}', {on: false}], ['class={props.on && "a"}', {on: false}]];
  for (const [a, props] of cases) {
    const source = `export default function C(props) { return <p ${a} />; }`;
    const {states} = expandSolid(source, {solid: 2});
    const real = shape(await renderSolid2(source, props));
    assert.ok(states.some(s => shape(s.html) === real), `${a}: ${real} not in ${states.map(s => s.html)}`);
  }
});

test('a list child may read its index in handlers, refs, property names and text expressions', () => {
  for (const body of [
    '(x, i) => <li onClick={() => select(i())}>{x.name}</li>',
    '(x, i) => <li ref={(el) => track(el, i())} />',
    '(item, index) => <li>{item.index}</li>',
    '(x, i) => <li title="t">{`#${i()}`}</li>',
    '(x, i) => <li>{String(i())}</li>',
    '(x, i) => <li onclick={() => select(i())} />',
    '(x, i) => <li>{Number(i())}</li>',
  ]) {
    const {unknowns, states} = expandSolid(`import { For } from 'solid-js';\nexport default function C(props) { return <ul><For each={props.xs}>{${body}}</For></ul>; }`, {solid: 2});
    assert.deepEqual(unknowns, [], body);
    assert.equal(states.length, 3, body);
  }
  // (a property named like the index is not the index, even where the markup depends on it)
  assert.deepEqual(expandSolid(`import { For } from 'solid-js';\nexport default function C(props) { return <ul><For each={props.xs}>{(item, index) => <li class={item.index ? "a" : "b"} />}</For></ul>; }`, {solid: 2}).unknowns, []);
  assert.deepEqual(expandSolid(`import { For } from 'solid-js';\nexport default function C(props) { return <ul><For each={props.xs}>{(item, index) => <li class={item?.index ? "a" : "b"} />}</For></ul>; }`, {solid: 2}).unknowns, []);
  // in what the markup depends on, it is still Unknown
  for (const body of ['(x, i) => <li>{i() ? <b /> : null}</li>', '(x, i) => <li data-first={i() === 0} />', '(x, i) => <li>{i() === 0 && <b />}</li>', '(x, i) => <li>{row(i())}</li>', '(x, i) => <li>{rows[i()]}</li>', '(item, index) => <li class={item?.[index()] ? "a" : "b"} />']) {
    const {unknowns} = expandSolid(`import { For } from 'solid-js';\nexport default function C(props) { return <ul><For each={props.xs}>{${body}}</For></ul>; }`, {solid: 2});
    assert.ok(unknowns.some(u => /index/.test(u.message)), body);
  }
});
