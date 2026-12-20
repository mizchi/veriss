// The value dialect (target: 'react' or 'isle') against its oracle: each state's markup equals what react-dom/server
// renders from the TSRX React target's output for that state's props.
//
// Normalized before comparing, and nothing else:
// - comments: the adapter's boundary markers (<!--isle-boundary:…-->) are not DOM;
// - the order of classes in class and of attributes on an element: neither is layout;
// - an empty attribute value: React writes disabled="", the adapter disabled, the same attribute in HTML;
// - an attribute whose value is not known statically: the adapter writes "dynamic" and names it in
//   data-veriss-dynamic; that attribute's value is compared as present, element by element, and the marker dropped;
// - the text of a value not known statically: the adapter writes the placeholder …, so the items are rendered with
//   title '…' (an input choice, not a rewrite of either side).
// The React target writes some elements' class as the class prop (React warns "Invalid DOM property `class`" and
// renders it as class); the markup is the same, so that warning is silenced here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {expandTsrx} from 'veriss-tsrx';
import {renderReact} from './react.mjs';

const fixture = name => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
const shape = html => html.replace(/<!--[^>]*-->/g, '').replace(/ class="([^"]*)"/g, (m, c) => ` class="${c.split(/\s+/).filter(Boolean).sort().join(' ')}"`)
  .replace(/<([a-z][\w-]*)((?:\s[^\s=>]+(?:="[^"]*")?)*)>/g, (m, tag, attrs) => `<${tag}${(attrs.match(/\s[^\s=>]+(?:="[^"]*")?/g) ?? []).map(a => a.replace(/=""$/, '')).sort().join('')}>`);
// A state's choices as props: enumerated props as they are, a list's item count as that many items.
const propsOf = choices => Object.fromEntries(Object.entries(choices).map(([k, v]) => k.startsWith('#for ') ? [k.slice(5), Array.from({length: v}, (_, i) => ({id: `i${i}`, title: '…'}))] : [k, v]));
// The two markups with the adapter's dynamic attribute values aligned to the render's (see above).
function align(state, real) {
  const a = state.split(/(<[^>]+>)/), b = real.split(/(<[^>]+>)/);
  if (a.length !== b.length) return [state, real];
  return [a.map((tok, i) => {
    const marker = / data-veriss-dynamic="([^"]*)"/.exec(tok);
    if (!marker) return tok;
    let out = tok.replace(marker[0], '');
    for (const name of marker[1].split(' ')) {
      const theirs = new RegExp(` ${name}="([^"]*)"`).exec(b[i]);
      if (theirs) out = out.replace(` ${name}="dynamic"`, theirs[0]);
    }
    return out;
  }).join(''), real];
}
const quiet = async render => {
  const error = console.error;
  console.error = (message, ...rest) => { if (!/Invalid DOM property `%s`|Invalid DOM property `class`/.test(String(message))) error(message, ...rest); };
  try { return await render(); } finally { console.error = error; }
};

test('value dialect: every state of the component is what the React target renders for its props, item and index included', async () => {
  const source = fixture('Board.tsrx');
  const {states, unknowns} = expandTsrx(source, {target: 'react', file: 'Board.tsrx'});
  assert.deepEqual(unknowns, []);
  // open (2) × mode (3) × items (0, 1, 2)
  assert.equal(states.length, 18);
  for (const s of states) {
    const html = await quiet(() => renderReact(source, propsOf(s.choices), 'Board.tsrx'));
    const [mine, theirs] = align(shape(s.html), shape(html));
    assert.equal(mine, theirs, JSON.stringify(s.choices));
  }
  // the index decides a class and a text: the first item differs from the second
  assert.ok(states.some(s => /<li class="first row tsrx-\w+" data-index="0">1\. …<\/li><li class="row tsrx-\w+" data-index="1">2\. …<\/li>/.test(shape(s.html))));
});

test('value dialect: components defined in the module are expanded in place, each state what the React target renders', async () => {
  const source = fixture('Cards.tsrx');
  const {states, unknowns} = expandTsrx(source, {target: 'react', file: 'Cards.tsrx'});
  assert.deepEqual(unknowns, []);
  // open (2) × mode (2) × items (0, 1, 2)
  assert.equal(states.length, 12);
  for (const s of states) {
    const html = await quiet(() => renderReact(source, propsOf(s.choices), 'Cards.tsrx'));
    const [mine, theirs] = align(shape(s.html), shape(html));
    assert.equal(mine, theirs, JSON.stringify(s.choices));
  }
  // the child's own scope class is on the child's elements (not on the one that holds its <style>), and the first card differs from the second
  assert.ok(states.some(s => /<article class="card first"><h3 class="name tsrx-\w+">…<\/h3><span class="badge warn">new<\/span><\/article><article class="card"><h3 class="name tsrx-\w+">/.test(shape(s.html))), JSON.stringify(states.map(s => shape(s.html))));
});
