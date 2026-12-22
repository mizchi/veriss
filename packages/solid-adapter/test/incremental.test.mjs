// ADR-0032 in Solid (through veriss-react): with a store, each child's summary is made once across the files checked,
// and a check reads the result of the same check without one, in both majors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createSourceStore } from 'veriss-adapter-core';
import { nodeModuleResolver } from 'veriss-react/resolve-node';
import { analyzeSolid } from '../src/index.mjs';

const files = {
  'Leaf.jsx': 'export function Leaf(props) {\n  return <ul class="leaf">{props.items.map(i => <li style={{width: "2000px"}}>{i}</li>)}</ul>;\n}\n',
  'App.jsx': "import { Leaf } from './Leaf';\nexport default function App() {\n  return <main class=\"app\"><Leaf /></main>;\n}\n",
};
const setup = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'veriss-solid-incremental-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  return dir;
};
const options = { pageCSS: '*{box-sizing:border-box;margin:0}', viewport: { min: 320, max: 1280 }, assumeText: true };
const check = (dir, solid, store) => {
  const file = path.join(dir, 'App.jsx');
  return analyzeSolid(readFileSync(file, 'utf8'), { ...options, solid, file, resolveModule: nodeModuleResolver(store ? { store } : {}), ...(store ? { store } : {}) });
};
const outcome = result => JSON.stringify({ status: result.status, findings: result.findings, unknowns: result.unknowns, states: result.states?.length });
const summaries = store => store.inc.stats().get('summary') ?? 0;

test('Solid: one store gives the results of checks without one, in both majors, and makes a summary once for each', () => {
  const dir = setup(), store = createSourceStore();
  for (const solid of [1, 2, 1, 2]) assert.equal(outcome(check(dir, solid, store)), outcome(check(dir, solid)), String(solid));
  assert.equal(summaries(store), 2);
});

test('Solid: after a child changes, a check through the store reads it', () => {
  const dir = setup(), store = createSourceStore();
  check(dir, 2, store);
  writeFileSync(path.join(dir, 'Leaf.jsx'), files['Leaf.jsx'].replace('2000px', '20px'));
  store.refresh();
  assert.equal(outcome(check(dir, 2, store)), outcome(check(dir, 2)));
  assert.equal(summaries(store), 2);
});
