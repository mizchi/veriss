// ADR-0032: with an incremental store, the .tsrx modules are its inputs and each component summary is made once for
// what it is made from; after a module changes, only the summaries that read it (and those that read theirs) are made
// again. The results are those of checks without a store.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createSourceStore} from 'veriss-adapter-core';
import {analyzeTsrx} from '../src/index.mjs';

const component = (name, body, css) => `export function ${name}() @{
  <>
    ${body}
    <style>${css}</style>
  </>
}`;
// Page renders Mid and Other; Mid renders Leaf.
const files = () => ({
  'src/leaf.tsrx': component('Leaf', '<div class="leaf">x</div>', '.leaf { width: 100px; }'),
  'src/mid.tsrx': `import { Leaf } from './leaf.tsrx';\n${component('Mid', '<section class="mid"><Leaf /></section>', '.mid { display: block; }')}`,
  'src/other.tsrx': component('Other', '<p class="other">y</p>', '.other { margin: 0; }'),
  'src/page.tsrx': `import { Mid } from './mid.tsrx';\nimport { Other } from './other.tsrx';\n${component('Page', '<main class="page"><Mid /><Other /></main>', '.page { display: grid; }')}`,
});
const options = {target: 'isle', pageCSS: '*{margin:0}', viewport: {min: 320, max: 1280}, sourceLines: true};
const check = (fs, file, store) => analyzeTsrx(fs[file], {...options, file, ...(store ? {store} : {resolve: f => fs[f]})});
// What a check reports (its timing aside).
const outcome = r => JSON.stringify({status: r.status, findings: r.findings, unknowns: r.unknowns, states: r.states?.length, dependencies: r.dependencies});
const made = store => store.inc.stats().get('summary') ?? 0;
const storeOf = fs => createSourceStore({load: f => fs[f] ?? null});

test('one store makes each component summary once across the modules checked, with the results of checks without one', () => {
  const fs = files(), store = storeOf(fs);
  for (const file of ['src/page.tsrx', 'src/mid.tsrx', 'src/leaf.tsrx']) assert.equal(outcome(check(fs, file, store)), outcome(check(fs, file)), file);
  // Leaf, Mid and Other, each once (Mid's check reads Leaf's summary from the store).
  assert.equal(made(store), 3);
});

test('after a module changes, only its summary and those of the components that render it are made again', () => {
  const fs = files(), store = storeOf(fs);
  check(fs, 'src/page.tsrx', store);
  assert.equal(made(store), 3);
  fs['src/leaf.tsrx'] = fs['src/leaf.tsrx'].replace('100px', '2000px');
  store.refresh();
  assert.equal(outcome(check(fs, 'src/page.tsrx', store)), outcome(check(fs, 'src/page.tsrx')));
  // Leaf and Mid again; Other as it was.
  assert.equal(made(store), 5);
});

test('a module set to the same text makes nothing again', () => {
  const fs = files(), store = storeOf(fs);
  check(fs, 'src/page.tsrx', store);
  store.set('src/leaf.tsrx', fs['src/leaf.tsrx']);
  check(fs, 'src/page.tsrx', store);
  assert.equal(made(store), 3);
});

test('a module the store has not read is read through its load', () => {
  const fs = files(), store = storeOf(fs);
  check(fs, 'src/page.tsrx', store);
  assert.deepEqual([...store.inc.keys()].sort(), ['src/leaf.tsrx', 'src/mid.tsrx', 'src/other.tsrx', 'src/page.tsrx']);
});

// page (a function that wraps the markup) changes what is analysed, and has no content to key a summary by.
test('a check with a page function and a store gives the results of one without a store, for each function', () => {
  const fs = files(), store = storeOf(fs);
  for (const page of [html => html, html => `<div style="width:200px">${html}</div>`]) {
    const withStore = analyzeTsrx(fs['src/page.tsrx'], {...options, file: 'src/page.tsrx', store, page});
    const without = analyzeTsrx(fs['src/page.tsrx'], {...options, file: 'src/page.tsrx', resolve: f => fs[f], page});
    assert.equal(outcome(withStore), outcome(without));
  }
});

test('the text given for a file is the store\'s, also where it cannot be read as a component', () => {
  const fs = files(), store = storeOf(fs);
  check(fs, 'src/page.tsrx', store);
  const broken = 'export function Leaf() @{ <div';
  analyzeTsrx(broken, {...options, file: 'src/leaf.tsrx', store});
  const now = {...fs, 'src/leaf.tsrx': broken};
  assert.equal(outcome(check(fs, 'src/page.tsrx', store)), outcome(check(now, 'src/page.tsrx')));
});

// A summary reads its component's part of the module (ADR-0032): its function and the declarations it reaches, the
// rest blanked. Badge and Card share kit.tsrx; Page renders both.
const kit = (card = '100px', badge = 'red', cardRenders = '') => ({
  'src/kit.tsrx': `${component('Card', `<div class="card">x${cardRenders}</div>`, `.card { width: ${card}; }`)}\n${component('Badge', '<span class="badge">y</span>', `.badge { color: ${badge}; }`)}\n`,
  'src/page.tsrx': `import { Card, Badge } from './kit.tsrx';\n${component('Page', '<main class="page"><Card /><Badge /></main>', '.page { display: block; }')}`,
});

test('after a component of a module changes, the summary of another it does not render is not made again', () => {
  const fs = kit(), store = storeOf(fs);
  check(fs, 'src/page.tsrx', store);
  assert.equal(made(store), 2);
  fs['src/kit.tsrx'] = kit('900px')['src/kit.tsrx'];
  store.refresh();
  const fresh = check(fs, 'src/page.tsrx');
  assert.equal(outcome(check(fs, 'src/page.tsrx', store)), outcome(fresh));
  // Card again; Badge as it was.
  assert.equal(made(store), 3);
});

// (A line added above Badge moves its lines, which its summary's messages name.)
test('a change of the lines above a component makes its summary again', () => {
  const fs = kit(), store = storeOf(fs);
  check(fs, 'src/page.tsrx', store);
  fs['src/kit.tsrx'] = kit('100px', 'red', '\n    ')['src/kit.tsrx'];
  store.refresh();
  assert.equal(outcome(check(fs, 'src/page.tsrx', store)), outcome(check(fs, 'src/page.tsrx')));
  assert.equal(made(store), 4);
});

test('a component that renders another of its module is made again after that one changes', () => {
  const fs = kit('100px', 'red', '<Badge />'), store = storeOf(fs);
  check(fs, 'src/page.tsrx', store);
  assert.equal(made(store), 2);
  fs['src/kit.tsrx'] = kit('100px', 'blue', '<Badge />')['src/kit.tsrx'];
  store.refresh();
  assert.equal(outcome(check(fs, 'src/page.tsrx', store)), outcome(check(fs, 'src/page.tsrx')));
  assert.equal(made(store), 4);
});
