import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {spanIndex, spansApart} from '../src/layout/region.mjs';

// A seeded generator, so a failure names its case.
const random = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test('a span index gives every item whose span is not apart from the query, in ascending order', () => {
  const next = random(7);
  for (let round = 0; round < 200; round++) {
    const scale = [1, 1e3, 1e6][round % 3];
    const spans = Array.from({length: 1 + Math.floor(next() * 40)}, () => {
      if (next() < 0.1) return null;
      const a = (next() - 0.3) * scale, b = a + next() * scale * (next() < 0.1 ? 1 : 0.05);
      return next() < 0.05 ? [b, a] : [a, b];
    });
    const near = spanIndex(spans);
    for (let k = 0; k < 20; k++) {
      const a = (next() - 0.3) * scale, query = [a, a + next() * scale * 0.05];
      const got = near(query);
      assert.deepEqual(got, [...got].sort((x, y) => x - y), 'ascending');
      const kept = spans.flatMap((s, i) => !s || !spansApart(s, query) ? [i] : []);
      for (const i of kept) assert.ok(got.includes(i), `round ${round}: item ${i} ${JSON.stringify(spans[i])} is not apart from ${JSON.stringify(query)}`);
    }
  }
});

test('a span index keeps a span that only touches the query within the rounding allowance', () => {
  // (Three spans over [0, 3]: the second ends just short of 2, the query starts at 2, on either side of a bucket edge.)
  const near = spanIndex([[0, 0.5], [1, 2 - 1e-7], [2.2, 3]]);
  assert.ok(!spansApart([1, 2 - 1e-7], [2, 2.1]));
  assert.ok(near([2, 2.1]).includes(1));
});

test('a span index gives every item for a query with no span', () => {
  assert.deepEqual(spanIndex([[0, 1], null, [5, 6]])(null), [0, 1, 2]);
  assert.deepEqual(spanIndex([null, null])([0, 1]), [0, 1]);
});

test('a span index over many coincident wide spans answers every query in linear time', () => {
  // (Texts on one line share a block span: stored in every bucket it covers, n of them cost n² per query.)
  const n = 600, spans = Array.from({length: n}, () => [0, 20]);
  const t = performance.now();
  const near = spanIndex(spans);
  for (const s of spans) assert.equal(near(s).length, n);
  assert.ok(performance.now() - t < 1000, `${Math.round(performance.now() - t)} ms`);
});
