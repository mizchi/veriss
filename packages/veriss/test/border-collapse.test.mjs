// border-collapse: collapse with uniform solid px borders (#59). Measured in Chromium (and equal in Firefox): every
// shared line of width w puts w/2 on each side; the table's border is half of each outer line (the wider of the
// table's and the cells' border wins), its padding and border-spacing are ignored, and the specified width is the sum
// of the columns. Each cell's border box runs from the middle of one line to the middle of the next.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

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

test('what stays Unknown: borders that differ, other styles, borders on rows', () => {
  const unknown = (css, pattern) => { const r = run(css); assert.equal(r.status, 'unknown'); assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_TABLE' && pattern.test(d.message)), JSON.stringify(r.diagnostics.map(d => d.message))); };
  unknown('.c{border:1px solid #000}.c:first-child{border-left-width:2px}', /cells with different borders/);
  unknown('.c{border:1px dashed #000}', /only solid borders/);
  unknown('.c{border:1px solid #000}tr{border:2px solid #000}', /border on/);
  unknown('.c{border:1px solid #000}.t{border:1px dotted #000}', /only solid borders/);
  unknown('.c{border:1px solid #000}.t .c{border-top-width:0}', /cells with different borders/);
  unknown('.t{border:3px solid #000;direction:rtl}.c{border:1px solid #000}', /right-to-left/);
});
