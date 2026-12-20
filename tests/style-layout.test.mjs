// Typed layout values (models/style/layout.ts): the types refuse what L1 cannot decide (tsc over types.check.ts), a value
// becomes the nested L1 configuration it is written for, and toConfig throws on the numbers the types cannot check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cell, flex, fr, grid, item, toConfig } from '../models/style/layout.ts';
import { leanOracle } from '../models/lean/oracle.mjs';

const root = new URL('../', import.meta.url).pathname;

test('the types refuse every case in models/style/types.check.ts, and accept the rest', () => {
  const r = spawnSync(`${root}node_modules/.bin/tsc`, ['-p', 'models/style'], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

// The card of tests/lean-nest.test.mjs, written as values.
const card = grid({ columns: [fr(1)], rows: [100] }, [
  cell({ column: [1, 2], row: [1, 2], padding: [10, 10, 10, 10], boxSizing: 'border-box' },
    flex({ gap: 10 }, [item({ basis: 0, grow: 1 }), item({ basis: 0, grow: 3 })])),
]);

test('a value becomes its nested L1 configuration', () => {
  assert.deepEqual(toConfig(card), {
    display: 'grid', columns: [{ fr: 1 }], rows: [{ px: 100 }], columnGap: 0, rowGap: 0,
    items: [{ column: [1, 2], row: [1, 2], justify: 'stretch', align: 'stretch', width: 'auto', height: 'auto',
      padding: [10, 10, 10, 10], boxSizing: 'border-box',
      child: { display: 'flex', gap: 10, justify: 'flex-start', alignItems: 'stretch',
        items: [{ basis: 0, grow: 1, shrink: 1, min: 0, height: 'auto' }, { basis: 0, grow: 3, shrink: 1, min: 0, height: 'auto' }] } }],
  });
  const row = flex({ wrap: true, alignContent: 'flex-start' }, [item({ basis: 50, height: 30, align: 'center' })]);
  assert.deepEqual(toConfig(row, { height: 90 }), { display: 'flex', height: 90, gap: 0, justify: 'flex-start', alignItems: 'stretch',
    wrap: 'wrap', alignContent: 'flex-start', items: [{ basis: 50, grow: 0, shrink: 1, min: 0, align: 'center', height: 30 }] });
});

const { skip, run: lean } = leanOracle();
test('the Lean oracle lays the value out', { skip }, () => {
  const [boxes] = lean([{ config: toConfig(card), W: 200 }]);
  assert.deepEqual(boxes.map(b => [b.x, b.y, b.w, b.h]), [
    ['0/1', '0/1', '200/1', '100/1'], ['10/1', '10/1', '85/2', '80/1'], ['125/2', '10/1', '255/2', '80/1'],
  ]);
});

test('toConfig throws on grid lines outside the tracks and on negative lengths', () => {
  assert.throws(() => toConfig(grid({ columns: [fr(1)], rows: [40] }, [cell({ column: [1, 3], row: [1, 2] })])), /column 1 \/ 3/);
  assert.throws(() => toConfig(grid({ columns: [fr(1)], rows: [40] }, [cell({ column: [1, 2], row: [2, 1] })])), /row 2 \/ 1/);
  assert.throws(() => toConfig(flex({}, [item({ basis: -1 })]), { height: 10 }), /basis/);
  assert.throws(() => toConfig(grid({ columns: [-5], rows: [40] }, [])), /column/);
});
