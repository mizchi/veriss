// Automatic table layout with percentage columns (CSS 2.2 §17.5.2.2, CSS Tables 3 §3.10 width distribution as
// Chromium implements it in table_layout_utils.cc; Firefox measured equal; WebKit equal except where auto columns
// share the room between their min- and max-content widths, as for automatic tables without percentages).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeLayout} from '../src/index.mjs';
import {autoTableColumns, autoTableMaxContent, clampPercents} from '../src/layout/auto-table.ts';
import {q, number} from '../src/layout/linear.ts';

const col = (min, max, extra = {}) => ({min: q(min), max: q(max), ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, q(v)]))});
// The column widths at an assignable width S (the table's width less its edges and spacing).
function widthsAt(pieces, S) {
  const s = q(S);
  const piece = pieces.find(p => (p.from === null || number(p.from) <= S) && (p.to === null || S < number(p.to)));
  assert.ok(piece, `no piece at ${S}`);
  if (piece.unknown) return piece.unknown;
  return piece.values.map(v => number(v.a) * number(s) + number(v.b));
}
const close = (actual, expected) => { assert.equal(actual.length, expected.length, JSON.stringify(actual)); actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-9, `column ${i}: ${v} vs ${expected[i]} (${JSON.stringify(actual)})`)); };

test('percentages are clamped in column order so their sum is at most 100%, and 0% is no percentage', () => {
  assert.deepEqual(clampPercents([q(60), null, q(60), q(10), q(0)]).map(p => p === null ? null : number(p)), [60, null, 40, null, null]);
  assert.deepEqual(clampPercents([q(25), q(75)]).map(number), [25, 75]);
});

test('percent columns that sum to 100% take their share once every share holds its minimum', () => {
  const pieces = autoTableColumns([col(21, 21, {percent: 25}), col(21, 21, {percent: 10}), col(21, 21, {percent: 65})]);
  close(widthsAt(pieces, 1000), [250, 100, 650]);
  close(widthsAt(pieces, 300), [75, 30, 195]);
});

test('percent columns take their share and auto columns share the rest by their min- and max-content', () => {
  const pieces = autoTableColumns([col(10, 10, {percent: 20}), col(40, 100), col(20, 300)]);
  // Above the auto maxima: 200 for the percent column, the 400 over the maxima shared 1 : 3 by max.
  close(widthsAt(pieces, 1000), [200, 200, 600]);
  // Between: the percent column 80, the autos grow from their minima by their share of max − min (60 : 280) of 320 − 60.
  close(widthsAt(pieces, 400), [80, 40 + 260 * 60 / 340, 20 + 260 * 280 / 340]);
  // Below the auto minima: the percent column holds its share, the autos keep their minima... until the percentage
  // guess itself is over the width: then the percent column grows from its minimum by what the autos leave.
  close(widthsAt(pieces, 70), [10, 40, 20]);
  close(widthsAt(pieces, 75), [15, 40, 20]);
});

test('a percent column below its minimum holds the minimum; the others still take their share', () => {
  const pieces = autoTableColumns([col(150, 150, {percent: 10}), col(20, 50)]);
  // 10% of 1000 is under 150: the column keeps 150, the auto column takes the rest (above its max).
  close(widthsAt(pieces, 1000), [150, 850]);
  close(widthsAt(pieces, 2000), [200, 1800]);
});

test('without auto columns the room over the percentages is shared in proportion to them', () => {
  const pieces = autoTableColumns([col(10, 10, {percent: 20}), col(10, 10, {percent: 20})]);
  close(widthsAt(pieces, 500), [250, 250]);
  const three = autoTableColumns([col(10, 10, {percent: 10}), col(10, 10, {percent: 30})]);
  close(widthsAt(three, 800), [200, 600]);
});

test('px columns keep their px beside percent columns, and auto columns take the rest', () => {
  const pieces = autoTableColumns([col(10, 10, {percent: 50}), col(30, 80, {fixed: 80}), col(10, 40)]);
  close(widthsAt(pieces, 1000), [500, 80, 420]);
});

test('below the percentage guess the percent columns grow from their minima: affine when one column grows', () => {
  // 50% (min 300) and 50% (min 10): under 600 the first holds 300, so only the second grows (S − 300).
  const pieces = autoTableColumns([col(300, 300, {percent: 50}), col(10, 10, {percent: 50})]);
  close(widthsAt(pieces, 500), [300, 200]);
  close(widthsAt(pieces, 800), [400, 400]);
  // Below every minimum: each column keeps its minimum (the table overflows).
  close(widthsAt(pieces, 200), [300, 10]);
});

test('below the percentage guess with several columns growing from unlike minima: Unknown (not affine in the width)', () => {
  const pieces = autoTableColumns([col(300, 300, {percent: 40}), col(100, 100, {percent: 30}), col(10, 10, {percent: 30})]);
  assert.match(String(widthsAt(pieces, 600)), /minimum/);
  // From 750 every share holds its minimum: exactly the shares again.
  close(widthsAt(pieces, 750), [300, 225, 225]);
  close(widthsAt(pieces, 1000), [400, 300, 300]);
});

test('the shrink-to-fit maximum of an auto-width table counts its percentages', () => {
  // max(Σmax = 150, non-percent max / (1 − 25%) = 133.3, 50 / 25% = 200) = 200.
  assert.equal(number(autoTableMaxContent([col(20, 50, {percent: 25}), col(20, 100)])), 200);
  // 100% with a non-percent column: no bound (the table takes the available width).
  assert.equal(autoTableMaxContent([col(20, 50, {percent: 100}), col(20, 100)]), null);
  // Only percent columns: the widest max / percentage.
  assert.equal(number(autoTableMaxContent([col(20, 50, {percent: 50}), col(20, 30, {percent: 50})])), 100);
});

// The engine: a table whose header cells have percentage widths.
const reset = '* { box-sizing: border-box; margin: 0; }\n';
const domain = {min: 320, max: 1600, height: {min: 400, max: 900}};
const cell = (tag, cls) => ({tag, classes: [cls], text: true});
const table = (heads, rows) => ({tag: 'table', classes: ['t'], children: [
  {tag: 'thead', classes: ['hd'], children: [{tag: 'tr', classes: ['hr'], children: heads.map(c => cell('th', c))}]},
  {tag: 'tbody', classes: ['bd'], children: rows.map(r => ({tag: 'tr', classes: ['br'], children: r.map(c => cell('td', c))}))}]});
const run = (tree, css, boxes, viewport = domain) => analyzeLayout(tree, {name: 'Page', css: reset + css, viewport, boxes});
const widthOf = (report, box, at) => {
  const row = report.sizes.find(s => s.box === box && s.rect && s.range && at >= s.range.min && at <= s.range.max);
  assert.ok(row, `${box} has no size at ${at}: ${JSON.stringify(report.diagnostics)}`);
  const v = x => Number((x ?? '0').split('/').reduce((n, d) => n / d));
  return v(row.inlineSize.constant) + v(row.inlineSize.coefficient) * at;
};

test('a 100%-wide automatic table with percentage header cells is laid out (before: U_LAYOUT_TABLE)', () => {
  const tree = table(['h0', 'h1', 'h2'], [['d0', 'd1', 'd2']]);
  const css = '.t { inline-size: 100%; border-spacing: 0; background: #fff; color: #000; }\nth, td { padding: 0 10px; font-size: 12px; line-height: 18px; }\n.h0 { inline-size: 25%; }\n.h1 { inline-size: 10%; }\n.h2 { inline-size: 65%; }';
  const boxes = Object.fromEntries(['.h0', '.h1', '.h2', '.d0', '.d1', '.d2'].map(k => [k, {minInlineSize: 1, intrinsicBlockSize: 18}]));
  const report = run(tree, css, boxes);
  assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics));
  assert.ok(Math.abs(widthOf(report, '.h0', 1000) - 250) < 1e-9);
  assert.ok(Math.abs(widthOf(report, '.d1', 1000) - 100) < 1e-9);
  assert.ok(Math.abs(widthOf(report, '.d2', 400) - 260) < 1e-9);
});

test('a percentage on a content-box cell is of the column (its border box) in an automatic table', () => {
  const tree = table(['h0', 'h1'], [['d0', 'd1']]);
  const css = '.t { inline-size: 100%; border-spacing: 0; background: #fff; color: #000; }\nth, td { padding: 0 10px; font-size: 12px; line-height: 18px; box-sizing: content-box; }\n.h0 { inline-size: 30%; }';
  const boxes = Object.fromEntries(['.h0', '.h1', '.d0', '.d1'].map(k => [k, {minInlineSize: 1, maxInlineSize: 20, intrinsicBlockSize: 18}]));
  const report = run(tree, css, boxes);
  assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics));
  assert.ok(Math.abs(widthOf(report, '.h0', 1000) - 300) < 1e-9);
  assert.ok(Math.abs(widthOf(report, '.d1', 1000) - 700) < 1e-9);
});

test('a percent column squeezed below its share with others growing is Unknown only where that happens', () => {
  // The last column (7%, nowrap 64px + 20px padding = 84px) holds its minimum below 84 / 7% = 1200px, where the other
  // columns grow from unlike minima toward their shares: not affine in the viewport width. From 1200px it is decided.
  const heads = ['h0', 'h1', 'h2'], tree = table(heads, [['d0', 'd1', 'dt']]);
  const css = '.t { inline-size: 100%; border-spacing: 0; background: #fff; color: #000; }\nth, td { padding: 0 10px; font-size: 12px; line-height: 18px; }\n.h0 { inline-size: 60%; }\n.h1 { inline-size: 33%; }\n.h2 { inline-size: 7%; }';
  const boxes = {...Object.fromEntries(['.h0', '.h1', '.h2', '.d1'].map(k => [k, {minInlineSize: 1, intrinsicBlockSize: 18}])), '.d0': {minInlineSize: 30, intrinsicBlockSize: 18}, '.dt': {minInlineSize: 64, intrinsicBlockSize: 18}};
  const report = run(tree, css, boxes, {min: 1024, max: 1600, height: {min: 400, max: 900}});
  const unknown = report.diagnostics.filter(d => d.code === 'U_LAYOUT_TABLE');
  assert.equal(unknown.length, 1, JSON.stringify(report.diagnostics));
  assert.ok(unknown[0].range && unknown[0].range.max <= 1200 && unknown[0].range.min === 1024, JSON.stringify(unknown[0]));
  assert.match(unknown[0].message, /percent/);
  assert.ok(Math.abs(widthOf(report, '.dt', 1400) - 98) < 1e-9);
});

test('an auto-width automatic table with percent columns shrinks to its percentage-implied maximum', () => {
  const tree = table(['h0', 'h1'], [['d0', 'd1']]);
  const css = '.t { border-spacing: 0; background: #fff; color: #000; }\nth, td { padding: 0; font-size: 12px; line-height: 18px; }\n.h0 { inline-size: 25%; }';
  const boxes = {'.h0': {minInlineSize: 20, maxInlineSize: 50, intrinsicBlockSize: 18}, '.d0': {minInlineSize: 20, maxInlineSize: 50, intrinsicBlockSize: 18}, '.h1': {minInlineSize: 20, maxInlineSize: 100, intrinsicBlockSize: 18}, '.d1': {minInlineSize: 20, maxInlineSize: 100, intrinsicBlockSize: 18}};
  const report = run(tree, css, boxes);
  assert.notEqual(report.status, 'unknown', JSON.stringify(report.diagnostics));
  // Table 200 wide: 25% = 50; the auto column takes the other 150.
  assert.ok(Math.abs(widthOf(report, '.h0', 1000) - 50) < 1e-9);
  assert.ok(Math.abs(widthOf(report, '.d1', 1000) - 150) < 1e-9);
});

test('percent columns stay Unknown with a reason where the model does not reach', () => {
  const tree = table(['h0', 'h1'], [['d0', 'd1']]);
  const boxes = Object.fromEntries(['.h0', '.h1', '.d0', '.d1'].map(k => [k, {minInlineSize: 1, intrinsicBlockSize: 18}]));
  const base = '.t { inline-size: 100%; border-spacing: 0; background: #fff; color: #000; }\nth, td { padding: 0; font-size: 12px; line-height: 18px; }\n';
  // A px and a percentage width in one column.
  const mixed = run(tree, base + '.h0 { inline-size: 30%; }\n.d0 { inline-size: 100px; }', boxes);
  assert.ok(mixed.diagnostics.some(d => d.code === 'U_LAYOUT_TABLE' && /percent/i.test(d.message)), JSON.stringify(mixed.diagnostics));
  // An auto-width table needs the max-content of its percent columns.
  const auto = run(tree, '.t { border-spacing: 0; background: #fff; color: #000; }\nth, td { padding: 0; font-size: 12px; line-height: 18px; }\n.h0 { inline-size: 30%; }', boxes);
  assert.equal(auto.status, 'unknown');
});

test('WebKit: a bordered table in a flex row is Unknown with the first-layout border reason', async () => {
  const {analyzeHTML} = await import('../src/html.mjs');
  const html = '<main class="t"><table><tbody><tr><td></td></tr></tbody></table></main>';
  const css = '*{box-sizing:border-box;margin:0;padding:0}.t{display:flex}table{width:50%;flex:none;border:1px solid #000;border-spacing:0}td{padding:0;block-size:20px}';
  const report = analyzeHTML(html, {name: 'P', css, viewport: {min: 320, max: 900}, ua: 'webkit'});
  assert.ok(report.diagnostics.some(d => d.code === 'U_LAYOUT_BROWSER' && /first layout/.test(d.message)), JSON.stringify(report.diagnostics));
  // Without the border it is the generic table reason.
  const plain = analyzeHTML(html, {name: 'P', css: css.replace('border:1px solid #000;', ''), viewport: {min: 320, max: 900}, ua: 'webkit'});
  assert.ok(plain.diagnostics.some(d => d.code === 'U_LAYOUT_BROWSER' && !/first layout/.test(d.message)), JSON.stringify(plain.diagnostics));
});

test('a column whose percentage is 0% (written, or left by the 100% cap) is Unknown: it does not share as an auto column', () => {
  // Chromium keeps such a column at its content minimum (measured); other browsers are not measured.
  const tree = table(['h0', 'h1'], [['d0', 'd1']]);
  const boxes = Object.fromEntries(['.h0', '.h1', '.d0', '.d1'].map(k => [k, {minInlineSize: 1, maxInlineSize: 20, intrinsicBlockSize: 18}]));
  const base = '.t { inline-size: 100%; border-spacing: 0; background: #fff; color: #000; }\nth, td { padding: 0; font-size: 12px; line-height: 18px; }\n';
  for (const css of ['.h0 { inline-size: 0%; }', '.h0 { inline-size: 30%; } .h1 { inline-size: 0%; }', '.h0 { inline-size: 100%; } .h1 { inline-size: 40%; }']) {
    const report = run(tree, base + css, boxes);
    assert.ok(report.diagnostics.some(d => d.code === 'U_LAYOUT_TABLE' && /0%/.test(d.message)), css + JSON.stringify(report.diagnostics));
  }
  assert.notEqual(run(tree, base + '.h0 { inline-size: 100%; }', boxes).status, 'unknown');
});
