// Lean L1 = Taffy (docs/adr/0029-taffy-host.md): every random L1 configuration (grid, flex, wrapping flex, nested, auto
// rows) lowered to Taffy has the Lean oracle's boxes, within Taffy's float32. Lowering without the flex compensation, or
// with Taffy's pixel rounding left on, gives other boxes: the comparison is not vacuous.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomGrid2, randomFlex2 } from '../models/layout/random.mjs';
import { randomNested } from '../models/layout/nest.mjs';
import { leanOracle, fracToNumber as num } from '../models/lean/oracle.mjs';
import { taffyOracle } from '../models/taffy/oracle.mjs';

// Taffy is built only where Lean is there to compare with (CI's lean job), not in every job that runs the root tests.
const lean = leanOracle(), taffy = lean.skip ? { skip: lean.skip } : taffyOracle();
const skip = lean.skip || taffy.skip;
const widths = [0, 13, 37, 64, 120, 190, 250, 333, 480, 777, 1200];
const kinds = {
  grid: i => randomGrid2(i), flex: i => randomFlex2(i), max: i => randomFlex2(i, { max: true }), wrap: i => randomFlex2(i, { wrap: true }),
  nested: i => randomNested(i, { depth: 3 }), auto: i => randomNested(i, { depth: 2, auto: true }),
};
const cases = Object.entries(kinds).flatMap(([kind, make]) =>
  Array.from({ length: 200 }, (_, i) => make(i + 1)).flatMap((config, i) => widths.map(W => ({ kind, seed: i + 1, config, W }))));
const input = () => cases.map(({ config, W }) => ({ config, W }));
let want;
const expected = () => want ??= lean.run(input());

/** The boxes Taffy places unlike Lean: positions only where Lean decides them (`ok`), sizes always. */
function misses(got) {
  const out = [];
  let compared = 0;
  expected().forEach((boxes, i) => {
    assert.ok(Array.isArray(boxes), `Lean refuses ${cases[i].kind} seed ${cases[i].seed}: ${boxes.outside}`);
    boxes.forEach((b, k) => {
      compared++;
      const l = [b.x, b.y, b.w, b.h].map(num);
      if (l.some((v, j) => (b.ok !== false || j >= 2) && Math.abs(v - got[i][k][j]) > 1e-3)) out.push({ ...cases[i], config: undefined, k, lean: l, taffy: got[i][k] });
    });
  });
  return { compared, misses: out };
}

test('Taffy lays every random L1 configuration out as Lean does', { skip }, t => {
  const { compared, misses: m } = misses(taffy.run(input()));
  t.diagnostic(`compared ${compared} boxes (${Object.keys(kinds).length} kinds, ${cases.length} widths)`);
  assert.ok(compared > 50000, 'the comparison is not vacuous');
  assert.deepEqual(m.slice(0, 5), []);
});

test('the flex compensation is needed: without it Taffy does not floor an item\'s content box at zero', { skip }, t => {
  const { misses: m } = misses(taffy.run(input(), { TAFFY_RAW: '1' }));
  const kindsHit = [...new Set(m.map(x => x.kind))];
  t.diagnostic(`without it ${m.length} boxes differ (${kindsHit.join(', ')})`);
  assert.ok(m.length > 0 && !kindsHit.includes('grid'));
});

test('the rounding must be off: Taffy rounds edges to whole pixels by default', { skip }, t => {
  const { misses: m } = misses(taffy.run(input(), { TAFFY_ROUND: '1' }));
  t.diagnostic(`with it ${m.length} boxes differ`);
  assert.ok(m.length > 0);
});
