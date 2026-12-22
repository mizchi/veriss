import test from 'node:test';
import assert from 'node:assert/strict';
import { createIncremental } from '../src/incremental.mjs';

// A store with one input table and counted derived queries.
const counted = () => {
  const inc = createIncremental();
  const runs = new Map();
  const count = name => runs.set(name, (runs.get(name) ?? 0) + 1);
  return { inc, runs, count, ran: name => runs.get(name) ?? 0 };
};

test('a derived value is computed once and then read from the store', () => {
  const { inc, count, ran } = counted();
  inc.set('a', 2);
  const double = inc.derived('double', (q, key) => { count('double'); return q.input(key) * 2; });
  assert.equal(double('a'), 4);
  assert.equal(double('a'), 4);
  assert.equal(ran('double'), 1);
});

test('changing an input recomputes what read it, and nothing else', () => {
  const { inc, count, ran } = counted();
  inc.set('a', 1); inc.set('b', 10);
  const plus = inc.derived('plus', (q, key) => { count(key); return q.input(key) + 1; });
  plus('a'); plus('b');
  inc.set('a', 5);
  assert.equal(plus('a'), 6);
  assert.equal(plus('b'), 11);
  assert.equal(ran('a'), 2);
  assert.equal(ran('b'), 1);
});

test('setting an input to an equal value recomputes nothing', () => {
  const { inc, count, ran } = counted();
  inc.set('a', 'x');
  const read = inc.derived('read', (q, key) => { count('read'); return q.input(key); });
  read('a');
  inc.set('a', 'x');
  read('a');
  assert.equal(ran('read'), 1);
});

test('a value recomputed to an equal result does not recompute its dependents (early cutoff)', () => {
  const { inc, count, ran } = counted();
  inc.set('n', 3);
  const parity = inc.derived('parity', (q, key) => { count('parity'); return q.input(key) % 2; });
  const label = inc.derived('label', (q, key) => { count('label'); return parity(key) ? 'odd' : 'even'; });
  assert.equal(label('n'), 'odd');
  inc.set('n', 5);
  assert.equal(label('n'), 'odd');
  assert.equal(ran('parity'), 2);
  assert.equal(ran('label'), 1);
});

test('a derived value that changes recomputes the values that read it', () => {
  const { inc, count, ran } = counted();
  inc.set('x', 1);
  const child = inc.derived('child', q => q.input('x') * 10);
  const parent = inc.derived('parent', () => { count('parent'); return child('k') + 1; });
  assert.equal(parent('p'), 11);
  inc.set('x', 2);
  assert.equal(parent('p'), 21);
  assert.equal(ran('parent'), 2);
});

test('the dependencies are the ones the last computation read', () => {
  const { inc, count, ran } = counted();
  inc.set('flag', true); inc.set('x', 1); inc.set('y', 2);
  const pick = inc.derived('pick', (q, key) => { count('pick'); return q.input('flag') ? q.input('x') : q.input('y'); });
  assert.equal(pick('k'), 1);
  inc.set('y', 20); // not read while flag is true
  assert.equal(pick('k'), 1);
  assert.equal(ran('pick'), 1);
  inc.set('flag', false);
  assert.equal(pick('k'), 20);
  inc.set('x', 100); // no longer read
  assert.equal(pick('k'), 20);
  assert.equal(ran('pick'), 2);
});

test('equality of a derived value can be given (a fingerprint)', () => {
  const { inc, count, ran } = counted();
  inc.set('s', 'abc');
  const summary = inc.derived('summary', (q, key) => ({ fingerprint: q.input(key).length, at: Math.random() }), { equals: (a, b) => a.fingerprint === b.fingerprint });
  const parent = inc.derived('parent', (q, key) => { count('parent'); return summary(key).fingerprint; });
  parent('s');
  inc.set('s', 'xyz');
  parent('s');
  assert.equal(ran('parent'), 1);
});

test('a cycle is an error, and the values it passed through are not kept', () => {
  const { inc } = counted();
  inc.set('loop', true);
  const a = inc.derived('a', (q, key) => q.input('loop') ? b(key) : 'done');
  const b = inc.derived('b', (q, key) => a(key));
  assert.throws(() => a('k'), /cycle: a\(k\) -> b\(k\) -> a\(k\)/);
  inc.set('loop', false);
  assert.equal(a('k'), 'done');
  assert.equal(b('k'), 'done');
});

test('a computation that throws is not kept: it runs again', () => {
  const { inc, count, ran } = counted();
  inc.set('a', 0);
  const inverse = inc.derived('inverse', (q, key) => { count('inverse'); const v = q.input(key); if (!v) throw new Error('zero'); return 1 / v; });
  assert.throws(() => inverse('a'), /zero/);
  assert.throws(() => inverse('a'), /zero/);
  assert.equal(ran('inverse'), 2);
  inc.set('a', 4);
  assert.equal(inverse('a'), 0.25);
});

test('reading an input that was never set is an error', () => {
  const { inc } = counted();
  const read = inc.derived('read', (q, key) => q.input(key));
  assert.throws(() => read('missing'), /input missing is not set/);
});

test('an input read outside a derived computation is an untracked read: refused', () => {
  const { inc } = counted();
  inc.set('a', 1);
  assert.throws(() => inc.input('a'), /outside a derived computation/);
});

// The soundness property: after any sequence of edits, every value read from the store equals the value computed from
// scratch on the same inputs. Random DAGs of derived nodes over random inputs, random edits, random reads.
test('incremental results equal results from scratch (random graphs and edits)', () => {
  for (let seed = 1; seed <= 200; seed++) {
    // (mulberry32: 32-bit integer arithmetic, so every bit of the state is kept.)
    let s = seed;
    const rand = n => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; };
    const inputs = 3 + rand(4), nodes = 4 + rand(8);
    // node i reads some inputs and some earlier nodes; a few take a branch on a value, and a few lose information (mod)
    const spec = Array.from({ length: nodes }, (_, i) => ({
      inputs: Array.from({ length: 1 + rand(2) }, () => rand(inputs)),
      nodes: i ? Array.from({ length: rand(3) }, () => rand(i)) : [],
      branch: rand(3) === 0, mod: 1 + rand(4),
    }));
    const values = Array.from({ length: inputs }, () => rand(10));
    const scratch = (i, vals) => {
      const sp = spec[i];
      let acc = sp.branch && vals[sp.inputs[0]] % 2 ? 100 : 0;
      for (const k of sp.branch && vals[sp.inputs[0]] % 2 ? sp.inputs.slice(0, 1) : sp.inputs) acc += vals[k];
      for (const n of sp.nodes) acc += scratch(n, vals);
      return acc % (sp.mod * 7);
    };
    const inc = createIncremental();
    values.forEach((v, k) => inc.set(`i${k}`, v));
    const node = inc.derived('node', (q, key) => {
      const sp = spec[key];
      const read = k => q.input(`i${k}`);
      let acc = sp.branch && read(sp.inputs[0]) % 2 ? 100 : 0;
      for (const k of sp.branch && read(sp.inputs[0]) % 2 ? sp.inputs.slice(0, 1) : sp.inputs) acc += read(k);
      for (const n of sp.nodes) acc += node(n);
      return acc % (sp.mod * 7);
    });
    for (let step = 0; step < 30; step++) {
      if (rand(2)) { const k = rand(inputs); values[k] = rand(10); inc.set(`i${k}`, values[k]); }
      const i = rand(nodes);
      assert.equal(node(i), scratch(i, values), `seed ${seed}, step ${step}, node ${i}`);
    }
  }
});

test('an input never set is loaded on its first read, and a later set of a new value is a change', () => {
  const disk = new Map([['a.vue', 'one']]);
  let loads = 0;
  const inc = createIncremental({ load: key => { loads++; return disk.get(key) ?? null; } });
  let runs = 0;
  const length = inc.derived('length', (q, key) => { runs++; return q.input(key)?.length ?? -1; });
  assert.equal(length('a.vue'), 3);
  assert.equal(length('b.vue'), -1); // missing: null, kept as a value
  assert.equal(loads, 2);
  // the driver reads every loaded input again: unchanged ones change nothing
  for (const key of inc.keys()) inc.set(key, disk.get(key) ?? null);
  assert.equal(length('a.vue'), 3);
  assert.equal(runs, 2);
  disk.set('b.vue', 'created');
  for (const key of inc.keys()) inc.set(key, disk.get(key) ?? null);
  assert.equal(length('b.vue'), 7);
  assert.equal(length('a.vue'), 3);
  assert.equal(runs, 3);
});

test('read is tracked inside a derived computation and a plain read outside one (code that is not cached)', () => {
  const inc = createIncremental({ load: () => 'loaded' });
  inc.set('a', 1);
  assert.equal(inc.read('a'), 1);
  assert.equal(inc.read('b'), 'loaded');
  let runs = 0;
  const viaRead = inc.derived('viaRead', (q, key) => { runs++; return inc.read(key); });
  assert.equal(viaRead('a'), 1);
  inc.set('a', 2);
  assert.equal(viaRead('a'), 2);
  assert.equal(runs, 2);
});

test('a computation that recovers from reading a missing input is computed again once the input is set', () => {
  const { inc } = counted();
  const orZero = inc.derived('orZero', (q, key) => { try { return q.input(key); } catch { return 0; } });
  assert.equal(orZero('x'), 0);
  inc.set('x', 1);
  assert.equal(orZero('x'), 1);
});
