// The part of a module a component's summary is made from (ADR-0032): what the component reaches by name, the rest
// blanked at the same positions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {componentSlice} from '../src/slice.mjs';

const module = `import { X } from './x.tsrx';
const size = 1;
const other = 2;
type Props = { a: string };
export function Card(props: Props) @{
  <div class="card"><Badge /></div>
}
function Badge() @{ <span>{size}</span> }
export function Lone() @{ <p>{other}</p> }
`;
const kept = (text, name) => componentSlice(text, name).split('\n').map(l => l.trim()).filter(Boolean);

test('a component keeps its declaration, the imports and what it reaches by name; the rest is blanked', () => {
  const out = componentSlice(module, 'Card');
  assert.equal(out.length, module.length);
  assert.deepEqual(out.split('\n').map(l => l.length), module.split('\n').map(l => l.length));
  assert.deepEqual(kept(module, 'Card'), ["import { X } from './x.tsrx';", 'const size = 1;', 'type Props = { a: string };', 'export function Card(props: Props) @{', '<div class="card"><Badge /></div>', '}', 'function Badge() @{ <span>{size}</span> }']);
  assert.deepEqual(kept(module, 'Lone'), ["import { X } from './x.tsrx';", 'const other = 2;', 'export function Lone() @{ <p>{other}</p> }']);
});

test('a statement that declares nothing is kept, and so is what it names', () => {
  const text = `${module}export { Lone as L };\n`;
  assert.ok(kept(text, 'Card').includes('export function Lone() @{ <p>{other}</p> }'));
  assert.ok(kept(text, 'Card').includes('const other = 2;'));
});

test('the default export is the component named default', () => {
  const text = 'const w = 1;\nexport default function Page() @{ <main>{w}</main> }\nfunction Unused() @{ <i /> }\n';
  assert.deepEqual(kept(text, 'default'), ['const w = 1;', 'export default function Page() @{ <main>{w}</main> }']);
});

test('a module that does not parse, or has no such component, is kept whole', () => {
  assert.equal(componentSlice('export function A() @{ <div>', 'A'), 'export function A() @{ <div>');
  assert.equal(componentSlice(module, 'Missing'), module);
});
