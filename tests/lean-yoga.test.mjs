// Lean L1 = Yoga (docs/adr/0028-yoga-host.md): a flex row lowered to Yoga has Lean's boxes, outside the reasons
// models/yoga/yoga.mjs names and at widths where no item is clamped. Each reason and the shrink compensation are shown
// to matter: without them Yoga's boxes differ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomFlex2 } from '../models/layout/random.mjs';
import { leanOracle, fracToNumber as num } from '../models/lean/oracle.mjs';
import { clamped, layout, outside } from '../models/yoga/yoga.mjs';

const { skip, run } = leanOracle();
const widths = [0, 13, 37, 64, 120, 190, 250, 333, 480, 777, 1200];
const kinds = { plain: {}, max: { max: true }, wrap: { wrap: true } };
const configs = Object.entries(kinds).flatMap(([kind, opts]) =>
  Array.from({ length: 1000 }, (_, i) => ({ kind, seed: i + 1, config: randomFlex2(i + 1, opts) })));

// Every configuration at every width, compared once: [{kind, seed, config, W, reasons, clamped, miss, rawMiss, boxes}].
let rows;
const compare = () => rows ??= (() => {
  const cases = configs.flatMap(c => widths.map(W => ({ ...c, W })));
  const out = run(cases.map(({ config, W }) => ({ config, W })));
  const differ = (lean, yoga) => lean.some((b, k) => b.some((v, j) => Math.abs(v - yoga[k][j]) > 1e-3));
  return cases.flatMap((c, i) => {
    const r = out[i];
    if (!Array.isArray(r) || r.some(b => b.ok === false)) return [];
    const boxes = r.map(b => [num(b.x), num(b.y), num(b.w), num(b.h)]);
    return [{ ...c, boxes, reasons: outside(c.config), clamped: clamped(c.config, boxes.map(([, , w]) => ({ w }))),
      miss: differ(boxes, layout(c.config, c.W)), rawMiss: () => differ(boxes, layout(c.config, c.W, { compensate: false })) }];
  });
})();

test('inside the reasons and at widths with no clamped item, Yoga lays a flex row out as Lean does', { skip }, t => {
  const inside = compare().filter(r => r.reasons.length === 0 && !r.clamped);
  const misses = inside.filter(r => r.miss).map(({ kind, seed, W }) => ({ kind, seed, W }));
  const boxes = inside.reduce((a, r) => a + r.boxes.length, 0);
  t.diagnostic(`compared ${boxes} boxes at ${inside.length} widths (${new Set(inside.map(r => `${r.kind}${r.seed}`)).size} configurations)`);
  assert.ok(inside.length > 3000 && new Set(inside.map(r => r.kind)).size === 3, 'the comparison is not vacuous');
  assert.deepEqual(misses, []);
});

test('each reason is needed: outside it, and only it, Yoga differs from Lean at widths with no clamped item', { skip }, t => {
  for (const reason of ['grow', 'basis', 'margin']) {
    const only = compare().filter(r => r.reasons.length === 1 && r.reasons[0].startsWith(reason) && !r.clamped);
    const misses = only.filter(r => r.miss).length;
    t.diagnostic(`${reason}: Yoga differs at ${misses} of ${only.length} widths`);
    assert.ok(misses > 0, `${reason}: no difference, so the reason is not shown to be needed`);
  }
});

test('the shrink compensation is needed: Yoga weighs shrinking by the border-box flex basis', { skip }, t => {
  const inside = compare().filter(r => r.reasons.length === 0 && !r.clamped);
  const misses = inside.filter(r => r.rawMiss()).length;
  t.diagnostic(`without it Yoga differs at ${misses} of ${inside.length} widths`);
  assert.ok(misses > 0);
});

test('a clamped item is Unknown: Yoga freezes it in fewer passes than CSS', { skip }, t => {
  const clampedRows = compare().filter(r => r.reasons.length === 0 && r.clamped);
  t.diagnostic(`Yoga differs at ${clampedRows.filter(r => r.miss).length} of ${clampedRows.length} widths with a clamped item`);
  // CSS: the first item shrinks to 0 and is frozen, the second takes the 10px left. Yoga grows the first one instead.
  const c = { display: 'flex', height: 60, items: [{ basis: 100, grow: 1, shrink: 2 }, { basis: 100 }] };
  const [lean] = run([{ config: c, W: 10 }]);
  assert.deepEqual(lean.map(b => num(b.w)), [0, 10]);
  assert.ok(clamped(c, lean.map(b => ({ w: num(b.w) }))));
  assert.deepEqual(layout(c, 10).map(b => b[2]), [110, 100]);
});
