// Typed layout values (models/style/layout.ts): the types refuse what L1 cannot decide (tsc over types.check.ts), a value
// becomes the nested L1 configuration it is written for, and toConfig throws on the numbers the types cannot check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cell, flex, fr, grid, item, slot, toConfig } from '../models/style/layout.ts';
import { leanOracle } from '../models/lean/oracle.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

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

// An auto row (docs/adr/0027-auto-rows.md) as tall as a one-line title: a slot's text contract that keeps it on one line
// gives the item a content height, its line height. veriss checks that the title does fit one line (models/style/check.ts).
const font = { family: 'Roboto', size: 16, lineHeight: 24 };
const titled = (title = slot('title', { font, wrap: 'one-line', characters: 'abc', maxLength: 20 })) =>
  grid({ columns: [fr(1)], rows: ['auto', 40], rowGap: 8 }, [
    cell({ column: [1, 2], row: [1, 2], padding: [6, 0, 6, 0] }, title),
    cell({ column: [1, 2], row: [2, 3] }, slot('body')),
  ]);

test('an auto row becomes {auto: true}, and a one-line slot its line height as content', () => {
  const c = toConfig(titled());
  assert.deepEqual(c.rows, [{ auto: true }, { px: 40 }]);
  assert.deepEqual(c.items[0].content, { height: 24 });
  assert.equal(c.items[1].content, undefined);
  const nowrap = toConfig(titled(slot('title', { font, wrap: 'nowrap', content: 'x' })));
  assert.deepEqual(nowrap.items[0].content, { height: 24 });
});

test('toConfig throws on an auto row whose height it cannot know', () => {
  // A slot with no text contract, or text that may wrap, has a height that depends on its content or the width.
  assert.throws(() => toConfig(titled(slot('title'))), /auto row 1.*slot "title"/);
  assert.throws(() => toConfig(titled(slot('title', { font, wrap: 'normal', content: 'x' }))), /auto row 1.*slot "title"/);
  // A wrapping flex row's height follows the width.
  assert.throws(() => toConfig(titled(flex({ wrap: true }, [item({ basis: 10, height: 10 })]))), /auto row 1.*wrapping/);
  // An item across an auto row and another row has no single row to size.
  assert.throws(() => toConfig(grid({ columns: [fr(1)], rows: ['auto', 40] }, [cell({ column: [1, 2], row: [1, 3] })])), /auto row 1.*spans/);
  // A written height is the item's contribution: what it holds does not matter.
  assert.doesNotThrow(() => toConfig(grid({ columns: [fr(1)], rows: ['auto'] }, [cell({ column: [1, 2], row: [1, 2], align: 'start', height: 30 }, slot('any'))])));
});

test('the Lean oracle sizes the auto row by the title: line height plus padding', { skip }, () => {
  const [boxes] = lean([{ config: toConfig(titled()), W: 300 }]);
  assert.deepEqual(boxes.map(b => [b.x, b.y, b.w, b.h]), [['0/1', '0/1', '300/1', '36/1'], ['0/1', '44/1', '300/1', '40/1']]);
});
