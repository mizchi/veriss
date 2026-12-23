// paintOrder looks rows up by path for every ancestor of every compared box. The accessibility rules compare every
// (target, cover) pair, so a lookup that scans the rows made a page of N repeated rows cost O(N³ × depth) (#12).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {paintOrder} from '../src/layout/paint-order.mjs';

// N rows under one parent, each with two children: P, P/0, P/0/i, P/0/i/0, P/0/i/1.
const rows = n => {
  const out = [{path: 'P'}, {path: 'P/0'}];
  for (let i = 0; i < n; i++) out.push({path: `P/0/${i}`}, {path: `P/0/${i}/0`}, {path: `P/0/${i}/1`});
  return out.map(r => ({...r, position: 'static', zIndex: null, paint: {opacity: '1'}}));
};
// Counts reads of `path` on the rows (a scan reads every row's path; an index reads none after it is built).
const counted = list => {
  let reads = 0;
  const wrapped = list.map(r => new Proxy(r, {get: (t, k) => { if (k === 'path') reads++; return t[k]; }}));
  return {wrapped, reads: () => reads};
};

test('paintOrder looks rows up by path without scanning them for each ancestor (#12)', () => {
  const cost = n => {
    const {wrapped, reads} = counted(rows(n));
    const {paintsAbove, layer} = paintOrder(wrapped);
    const leaves = wrapped.filter(r => r.path.split('/').length === 4);
    const before = reads();
    for (const a of leaves) for (const b of leaves) if (a !== b) paintsAbove(a, layer(a), b, layer(b));
    return (reads() - before) / (leaves.length * (leaves.length - 1));
  };
  // Path reads per compared pair stay the same when the rows double; a scan would double them.
  const small = cost(20), large = cost(40);
  assert.ok(large < small * 1.2, `per pair: ${small.toFixed(1)} reads at 20 rows, ${large.toFixed(1)} at 40`);
});
