// Nested L1 (models/lean/L1/Nest.lean): a hand-computed case, the configurations the oracle refuses, and the engine
// against the Lean oracle on random nested configurations. Skipped where Lean (elan) is not installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeHTML } from '../packages/veriss/src/html.ts';
import { nestedCSS, nestedHTML, randomNested, countBoxes, places, tolerances } from '../models/layout/nest.mjs';
import { leanOracle, frac, eqFrac as eq } from '../models/lean/oracle.mjs';

const { skip, run: lean } = leanOracle();

// A 1fr grid cell with 10px of padding holds a flex row whose items grow 1 : 3 across 170px (180px less a 10px gap).
const card = {
  display: 'grid', columns: [{ fr: 1 }], rows: [{ px: 100 }],
  items: [{ column: [1, 2], row: [1, 2], width: 'auto', height: 'auto', padding: [10, 10, 10, 10], boxSizing: 'border-box',
    child: { display: 'flex', gap: 10, items: [{ basis: 0, grow: 1 }, { basis: 0, grow: 3 }] } }],
};

test('a nested flex row is laid out in its grid item\'s content box', { skip }, () => {
  const [boxes] = lean([{ config: card, W: 200 }]);
  assert.deepEqual(boxes.map(b => [b.x, b.y, b.w, b.h]), [
    ['0/1', '0/1', '200/1', '100/1'],
    ['10/1', '10/1', '85/2', '80/1'],
    ['125/2', '10/1', '255/2', '80/1'],
  ]);
});

test('the oracle refuses a nested container with its own height, and a child in an auto-height item of a wrapping row', { skip }, () => {
  const ownHeight = structuredClone(card); ownHeight.items[0].child.height = 50;
  const wrap = { display: 'flex', height: 100, wrap: 'wrap', items: [{ basis: 50, child: { display: 'flex', items: [{ basis: 10 }] } }] };
  const written = structuredClone(wrap); written.items[0].height = 40;
  const [a, b, c] = lean([ownHeight, wrap, written].map(config => ({ config, W: 200 })));
  assert.match(a.outside, /nested container's height/);
  assert.match(b.outside, /wrapping flex container needs a height/);
  assert.ok(Array.isArray(c), JSON.stringify(c));
});

test('a grid takes no height of its own, so a grid with height: auto is laid out as one without', { skip }, () => {
  const [auto, none, flex] = lean([{ ...card, height: 'auto' }, card, { display: 'flex', height: 'auto', items: [{ basis: 10 }] }].map(config => ({ config, W: 200 })));
  assert.deepEqual(auto, none);
  assert.match(flex.outside, /height auto/);
});

test('a box is nested by its depth, and its place counts the items before it, not every box', () => {
  const leaf = { basis: 10 }, row = (...items) => ({ display: 'flex', items });
  const c = row({ ...leaf, child: row(leaf, { ...leaf, child: row(leaf, leaf) }) }, leaf, { ...leaf, child: row(leaf) });
  assert.deepEqual(places(c).map(p => [p.depth, p.before]), [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [0, 1], [0, 2], [1, 2]]);
  assert.equal(places(c).length, countBoxes(c));
  for (const browser of ['chromium', 'firefox']) assert.ok(tolerances(c, browser).flat().every(t => t === 0.05), browser);
  assert.deepEqual(tolerances(c, 'webkit').map(([at, size]) => [(at - 0.05) * 64, size]).map(([n, s]) => [Math.round(n), s]), places(c).map(p => [p.before, 0.05]));
});

// The engine's box at width W: the size row whose region holds (W, 700). (As in tests/lean-oracle.test.mjs.)
const at = (a, w, h) => { const [cw, ch, c0] = [frac(a.coefficient), frac(a.heightCoefficient ?? '0'), frac(a.constant)];
  const n = cw[0] * w[0] * ch[1] * h[1] * c0[1] + ch[0] * h[0] * cw[1] * w[1] * c0[1] + c0[0] * cw[1] * w[1] * ch[1] * h[1]; return [n, cw[1] * w[1] * ch[1] * h[1] * c0[1]]; };
const holds = (row, w, h) => { const inside = (r, v) => { const lo = frac(r.minExact), hi = frac(r.maxExact), [a, b] = v;
    const ge = (x, y) => x[0] * y[1] >= y[0] * x[1], gt = (x, y) => x[0] * y[1] > y[0] * x[1];
    return (r.minInclusive ? ge([a, b], lo) : gt([a, b], lo)) && (r.maxInclusive ? ge(hi, [a, b]) : gt(hi, [a, b])); };
  return inside(row.range, w) && (!row.heightRange || inside(row.heightRange, h)) && (row.region?.constraints ?? []).every(c => { const [n, d] = at(c, w, h); return c.strict ? n * d > 0n : n * d >= 0n; }); };

// An auto row as tall as its tallest item: a 24px line of content plus 4px padding top and bottom (32px), against a nested
// grid of two 10px rows with a 6px gap (26px) and 2px margins (30px). The grid item then stretches to the row less its
// margins (28px), and the next px row starts after the row and the row gap (37px).
const autoRows = {
  display: 'grid', columns: [{ fr: 1 }, { fr: 1 }], rows: [{ auto: true }, { px: 20 }], rowGap: 5,
  items: [
    { column: [1, 2], row: [1, 2], padding: [4, 0, 4, 0], boxSizing: 'border-box', content: { height: 24 } },
    { column: [2, 3], row: [1, 2], margin: [2, 0, 2, 0], child: { display: 'grid', columns: [{ fr: 1 }], rows: [{ px: 10 }, { px: 10 }], rowGap: 6, items: [] } },
    { column: [1, 3], row: [2, 3] },
  ],
};

test('an auto row is as tall as its tallest item, and the rows after it move down', { skip }, () => {
  const [boxes] = lean([{ config: autoRows, W: 200 }]);
  assert.deepEqual(boxes.map(b => [b.x, b.y, b.w, b.h]), [
    ['0/1', '0/1', '100/1', '32/1'],
    ['100/1', '2/1', '100/1', '28/1'],
    ['0/1', '37/1', '200/1', '20/1'],
  ]);
});

test('the oracle refuses an auto row it cannot size: an item spanning it with another row, a wrapping child', { skip }, () => {
  const spanning = structuredClone(autoRows); spanning.items[2].row = [1, 3];
  const wrapping = structuredClone(autoRows); wrapping.items[1].child = { display: 'flex', wrap: 'wrap', items: [{ basis: 10, height: 10 }] };
  const [a, b] = lean([spanning, wrapping].map(config => ({ config, W: 200 })));
  assert.match(a.outside, /auto row/);
  assert.match(b.outside, /auto row/);
});

for (const auto of [false, true]) test(`Lean = engine (nested${auto ? ', auto rows and content heights' : ''}, 60 random configurations)`, { skip }, t => {
  const ws = [1, 37, 120.5, 200, 333, 480, 640, 799];
  const configs = Array.from({ length: 60 }, (_, i) => randomNested(i + 1, { auto }));
  const out = lean(configs.flatMap(config => ws.map(W => ({ config, W }))));
  let compared = 0, nestedCompared = 0, unknown = 0; const misses = [];
  for (const [i, config] of configs.entries()) {
    const where = places(config);
    const report = analyzeHTML(`<html lang="en"><body>${nestedHTML(config)}</body></html>`, { name: 'P', viewport: { min: 1, max: 800, height: { min: 600, max: 900 } },
      css: `*{margin:0;padding:0;border:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}${nestedCSS(config)}` });
    if (report.status === 'unknown') { unknown++; continue; }
    for (const [j, W] of ws.entries()) {
      const w = frac(String(W * 2)), w2 = [w[0], 2n], h = [700n, 1n];
      for (let k = 0; k < countBoxes(config); k++) {
        const row = (report.sizes ?? []).find(r => r.box === `.b${k}` && r.rect && holds(r, w2, h));
        if (!row) continue;
        const got = out[i * ws.length + j][k]; compared++; if (where[k].depth > 0) nestedCompared++;
        const keys = [['w', 'inlineSize'], ['h', 'blockSize'], ...(got.ok ? [['x', 'inlineStart'], ['y', 'blockStart']] : [])];
        for (const [key, field] of keys) if (!eq(frac(got[key]), at(row.rect[field], w2, h))) misses.push(`seed ${i + 1} W ${W} box ${k} ${key}: Lean ${got[key]}, engine ${at(row.rect[field], w2, h).join('/')}`);
      }
    }
  }
  assert.equal(misses.slice(0, 5).join('\n'), '');
  t.diagnostic(`compared ${compared} boxes, ${nestedCompared} nested (${unknown} configurations Unknown)`);
  assert.ok(nestedCompared > 200, `compared ${compared} boxes, ${nestedCompared} nested (${unknown} configurations Unknown)`);
});
