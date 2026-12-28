// border-collapse: collapse with uniform solid px borders (#59). Measured in Chromium (and equal in Firefox): every
// shared line of width w puts w/2 on each side; the table's border is half of each outer line (the wider of the
// table's and the cells' border wins), its padding and border-spacing are ignored, and the specified width is the sum
// of the columns. Each cell's border box runs from the middle of one line to the middle of the next.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

const row = '<tr><td class="c"><div class="k"></div></td><td class="c"><div class="k"></div></td><td class="c"><div class="k"></div></td></tr>';
const html = `<table class="t"><tbody>${row}${row}</tbody></table>`;
const run = (css, layout = 'fixed') => analyzeHTML(html, {name: 'T', viewport: {min: 400, max: 800, height: {min: 300, max: 600}},
  css: `*{margin:0;box-sizing:content-box}.t{table-layout:${layout};width:300px;border-collapse:collapse}.c{padding:4px}.k{display:block;height:20px}${css}`});
const value = text => { const [n, d = '1'] = String(text).split('/'); return Number(n) / Number(d); };
const rect = (report, path) => { const r = report.sizes.find(s => s.path === path && s.rect).rect; return [r.inlineStart, r.blockStart, r.inlineSize, r.blockSize].map(a => value(a.constant)); };
// Paths: the table is T (the report's name); its tbody T/0; rows T/0/r; cells T/0/r/c; their div T/0/r/c/0.
const table = 'T', cell = (r, c) => `T/0/${r}/${c}`, inner = (r, c) => `T/0/${r}/${c}/0`;
const verified = report => assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics.map(d => d.message)));

test('1px borders on the cells: halves on every line, the table grows by the outer halves', () => {
  const r = run('.c{border:1px solid #000}');
  verified(r);
  assert.deepEqual(rect(r, table).slice(2), [301, 59]);
  assert.deepEqual(rect(r, cell(0, 0)), [0.5, 0.5, 100, 29]);
  assert.deepEqual(rect(r, inner(0, 0)), [5, 5, 91, 20]);
  assert.deepEqual(rect(r, inner(0, 1)), [105, 5, 91, 20]);
  assert.deepEqual(rect(r, cell(1, 2)), [200.5, 29.5, 100, 29]);
});

test('odd widths split exactly (no pixel rounding)', () => {
  const r = run('.c{border:3px solid #000}');
  verified(r);
  assert.deepEqual(rect(r, table).slice(2), [303, 65]);
  assert.deepEqual(rect(r, cell(0, 0)), [1.5, 1.5, 100, 31]);
  assert.deepEqual(rect(r, inner(0, 0)), [7, 7, 89, 20]);
});

test('a wider table border wins on the outer lines, a wider cell border everywhere', () => {
  const thick = run('.t{border:3px solid #000}.c{border:1px solid #000}');
  verified(thick);
  assert.deepEqual(rect(thick, table).slice(2), [303, 63]);
  assert.deepEqual(rect(thick, cell(0, 0)), [1.5, 1.5, 100, 30]);
  assert.deepEqual(rect(thick, inner(0, 0)), [7, 7, 90, 20]);
  assert.deepEqual(rect(thick, inner(0, 1)), [106, 7, 91, 20]);
  const thin = run('.t{border:1px solid #000}.c{border:3px solid #000}');
  verified(thin);
  assert.deepEqual(rect(thin, table).slice(2), [303, 65]);
  assert.deepEqual(rect(thin, inner(0, 0)), [7, 7, 89, 20]);
});

test('border-spacing and the table padding are ignored', () => {
  const r = run('.t{border-spacing:10px;padding:8px}.c{border:1px solid #000}');
  verified(r);
  assert.deepEqual(rect(r, table).slice(2), [301, 59]);
  assert.deepEqual(rect(r, cell(0, 0)), [0.5, 0.5, 100, 29]);
});

test('borders that differ between lines, and borders on rows, are laid out line by line', () => {
  const first = run('.c{border:1px solid #000}.c:first-child{border-left-width:2px}');
  verified(first);
  assert.deepEqual(rect(first, cell(0, 0)).slice(0, 2), [1, 0.5]);
  const rows = run('.c{border:1px solid #000}tr{border:2px solid #000}');
  verified(rows);
  assert.deepEqual(rect(rows, cell(0, 0)).slice(0, 2), [1, 1]);
  const open = run('.c{border:1px solid #000}.t .c{border-top-width:0}');
  verified(open);
  assert.deepEqual(rect(open, cell(0, 0)).slice(0, 2), [0.5, 0]);
});

test('what stays Unknown: borders that differ along a line, other styles', () => {
  const unknown = (css, pattern) => { const r = run(css); assert.equal(r.status, 'unknown'); assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_TABLE' && pattern.test(d.message)), JSON.stringify(r.diagnostics.map(d => d.message))); };
  unknown('.c{border:1px solid #000}.c:first-child{border-bottom-width:2px}', /cells with different borders/);
  unknown('.c{border:1px dashed #000}', /only solid borders/);
  unknown('.c{border:1px solid #000}tbody{border:2px solid #000}', /border on/);
  unknown('.c{border:1px solid #000}.t{border:1px dotted #000}', /only solid borders/);
  unknown('.t{border:3px solid #000;direction:rtl}.c{border:1px solid #000}', /right-to-left/);
});

// Rows underlined by their cells or by the row, the usual look of a data table (measured in Chromium and Firefox,
// e2e/layout-border-collapse-lines.spec.mjs).
const rowsAt = r => [0, 1].map(i => rect(r, cell(i, 0)).slice(1).filter((_, k) => k !== 1));
test('a line only below the rows: half in each row, the outer half on the table', () => {
  for (const css of ['.c{border-bottom:1px solid #000}', 'tr{border-bottom:1px solid #000}']) {
    const r = run(css);
    verified(r);
    assert.deepEqual(rect(r, table).slice(2), [300, 58], css);
    assert.deepEqual(rowsAt(r), [[0, 28.5], [28.5, 29]], css);
    assert.deepEqual(rect(r, inner(1, 1)), [104, 33, 92, 20], css);
  }
});

test('no line below the last row', () => {
  const r = run('.c{border-bottom:1px solid #000}tr:last-child .c{border-bottom:none}');
  verified(r);
  assert.deepEqual(rowsAt(r), [[0, 28.5], [28.5, 28.5]]);
  assert.deepEqual(rect(r, table).slice(2), [300, 57]);
});

test('the wider of two borders on one line wins', () => {
  assert.deepEqual(rowsAt(run('.c{border-bottom:3px solid #000;border-top:1px solid #000}')), [[0.5, 30], [30.5, 31]]);
  assert.deepEqual(rowsAt(run('.t{border-top:2px solid #000}.c{border-bottom:1px solid #000}')), [[1, 29.5], [30.5, 29]]);
});

test('a line whose width changes from cell to cell, or taken away by hidden, stays Unknown', () => {
  for (const css of ['.c:first-child{border-bottom:1px solid #000}', 'tr:first-child .c:first-child{border:4px solid #000}', '.c{border-bottom:1px solid #000}tr:last-child .c{border-top:hidden}', '.c{border-bottom:1px dashed #000}', 'tbody{border-bottom:1px solid #000}'])
    assert.equal(run(css).status, 'unknown', css);
});

test('a border width set by a custom property on the row or the row group reaches the cells', () => {
  assert.deepEqual(rowsAt(run('.t{--b:1px}tr{--b:8px}.c{border-bottom:var(--b) solid #000}')), [[0, 32], [32, 36]]);
  assert.deepEqual(rowsAt(run('.t{--b:1px}tbody{--b:6px}.c{border-bottom:var(--b) solid #000}')), [[0, 31], [31, 34]]);
});

test('a row that is not shown has no borders on the lines around it', () => {
  const r = run('.c{border-bottom:1px solid #000}tr:first-child{display:none;border-top:10px solid #000}');
  verified(r);
  assert.deepEqual(rect(r, table).slice(2), [300, 29]);
  assert.deepEqual(rect(r, inner(1, 0)).slice(0, 2), [4, 4]);
  assert.equal(run('.t{border:3px solid #000}tr{display:none}').status, 'unknown');
});
