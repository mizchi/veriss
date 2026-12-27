// storedSummary (ADR-0032): a summary kept in the store under what it is made from, its kind with the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSourceStore, storeResolver, storedSummary } from '../src/index.mjs';

const files = { '/a.x': 'A' };
const counted = () => { const made = []; return { made, make: input => { made.push(input.options); return { source: input.source, options: input.options }; } }; };
const summary = (store, kind, make, options = { viewport: { min: 0, max: 100 } }) =>
  storedSummary(store, { kind, file: '/a.x', name: 'default', named: 'a.x', options, given: {}, fingerprintOptions: options, make });

test('a summary of another kind is made apart, one of the same kind is read from the store', () => {
  const store = createSourceStore({ load: f => files[f] ?? null }), { made, make } = counted();
  summary(store, ['graph', { maxStates: 1 }], make);
  summary(store, ['graph', { maxStates: 1 }], make);
  summary(store, ['graph', { maxStates: 2 }], make);
  assert.equal(made.length, 2);
});

test('a kind holding a function has no key: the summary is made for each call, through the store\'s source', () => {
  const store = createSourceStore({ load: f => files[f] ?? null }), { made, make } = counted();
  const out = summary(store, ['graph', { theme: { color: () => 'red' } }], make);
  summary(store, ['graph', { theme: { color: () => 'red' } }], make);
  assert.equal(made.length, 2);
  assert.equal(out.source, 'A');
});

const resolved = (store, make, answer) => {
  const options = { viewport: { min: 0, max: 100 } }, resolve = storeResolver(store, () => answer);
  return storedSummary(store, { kind: 'k', file: '/a.x', name: 'default', named: 'a.x', options, given: {}, fingerprintOptions: options, resolve, make: input => { resolve('./m', '/a.x'); return make(input); } });
};

test('resolvers that answer the same file and text agree, whatever the order of the fields', () => {
  const store = createSourceStore({ load: f => files[f] ?? null }), { made, make } = counted();
  resolved(store, make, { file: '/m', source: 'M' });
  resolved(store, make, { source: 'M', file: '/m' });
  assert.equal(made.length, 1);
});

test('a refresh drops the summaries of answers no check has given since the one before', () => {
  const store = createSourceStore({ load: f => files[f] ?? null }), { made, make } = counted();
  const kept = () => [...store.summaries.made.values()].reduce((n, m) => n + m.size, 0);
  for (let i = 0; i < 20; i++) { resolved(store, make, { file: '/m', source: `M${i}` }); store.refresh(); }
  assert.ok(kept() <= 1, `${kept()} kept`);
  // The one in use stays, and is not made again.
  resolved(store, make, { file: '/m', source: 'M19' });
  assert.equal(made.length, 20);
  // One dropped is made again when it is asked for.
  resolved(store, make, { file: '/m', source: 'M0' });
  assert.equal(made.length, 21);
});
