import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {expandTsrx} from 'veriss-tsrx';
import {renderTsrx} from './ssr.mjs';

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
// The markup without what is not DOM (boundary comments, hydration keys), classes as a sorted set, attributes in any
// order, and each text as T: the adapter writes a placeholder for {expressions}, the render their values.
const shape = html => html.replace(/<!--[^>]*-->/g, '').replace(/ _hk=\S+/g, '').replace(/ class="([^"]*)"/g, (m, c) => ` class="${c.split(/\s+/).filter(Boolean).sort().join(' ')}"`)
  .replace(/>\s+</g, '><').replace(/>([^<]+)</g, '>T<').replace(/\s+/g, ' ').trim()
  .replace(/<([a-z][\w-]*)((?:\s[^\s=>]+(?:="[^"]*")?)*)>/g, (m, tag, attrs) => `<${tag}${(attrs.match(/\s[^\s=>]+(?:="[^"]*")?/g) ?? []).sort().join('')}>`);

test('the states of a .tsrx component are exactly the markups the Solid target renders for its props', async () => {
  const source = fixture('Panel.tsrx');
  const {states, unknowns} = expandTsrx(source, {file: 'Panel.tsrx'});
  assert.deepEqual(unknowns, []);
  const expanded = new Set(states.map(s => shape(s.html)));
  const rendered = new Set();
  for (const open of [true, false]) for (const mode of ['list', 'grid', 'none']) for (const count of [0, 1, 2]) {
    const items = Array.from({length: count}, (_, i) => ({id: `i${i}`, title: 'x'}));
    rendered.add(shape(await renderTsrx(source, {open, mode, items}, 'Panel.tsrx')));
  }
  assert.deepEqual([...expanded].sort(), [...rendered].sort());
});

test('an unkeyed @for renders each item\'s text, and a class condition is a state per value', async () => {
  const source = fixture('Titles.tsrx');
  const {states, unknowns} = expandTsrx(source, {file: 'Titles.tsrx'});
  assert.deepEqual(unknowns, []);
  const rendered = new Set();
  for (const dense of [true, false]) for (const count of [0, 1, 2])
    rendered.add(shape(await renderTsrx(source, {dense, items: Array.from({length: count}, (_, i) => ({id: `i${i}`, title: 'x'}))}, 'Titles.tsrx')));
  assert.deepEqual([...new Set(states.map(s => shape(s.html)))].sort(), [...rendered].sort());
});

test('a keyed @for that reads the item renders it empty under Solid 2.0, which is why veriss-tsrx reports it Unknown', async () => {
  const source = `export default function C({ items }: { items: { id: string; title: string }[] }) @{\n  <ul>@for (const item of items; key item.id) { <li>{item.title}</li> }</ul>\n}`;
  assert.equal(await renderTsrx(source, {items: [{id: 'a', title: 'A'}]}), '<ul><li></li></ul>');
  assert.ok(expandTsrx(source).unknowns.some(u => u.code === 'U_TSRX_FOR_KEYED_ITEM'));
});
