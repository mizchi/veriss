import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// Measured in Chromium, Firefox and WebKit (e2e/layout-table-hidden-cells.spec.mjs): a hidden cell or row is not there.
const row = (tag, cells = 3) => `<tr>${`<${tag} class="c"><div class="k"></div></${tag}>`.repeat(cells)}</tr>`;
const run = css => analyzeHTML(`<html lang="en"><body><table class="t" aria-label="t"><thead>${row('th')}</thead><tbody>${row('td')}${row('td')}</tbody></table></body></html>`, {name: 'P', block: true, viewport: {min: 400, max: 900, height: {min: 600, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.t{border-spacing:0;table-layout:fixed;width:300px}.c{padding:6px 10px}.k{height:20px}${css}`});
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
// [x, width] of a cell of the given row at a viewport width; null where it is not laid out.
const at = (report, path, width) => { const s = report.sizes.find(s => s.path === `P/0/0/${path}` && s.rect && width >= s.range.min && width <= s.range.max); return s ? ['inlineStart', 'inlineSize'].map(k => num(s.rect[k].constant) + width * num(s.rect[k].coefficient)) : null; };
const verified = report => assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics.map(d => d.message)));

test('a column hidden in every row leaves its width to the others', () => {
  const r = run('.c:nth-child(2){display:none}');
  verified(r);
  assert.deepEqual([at(r, '0/0/0', 500), at(r, '0/0/1', 500), at(r, '0/0/2', 500), at(r, '1/1/2', 500)], [[0, 150], null, [150, 150], [150, 150]]);
});

test('a column hidden by a media query is hidden only there', () => {
  const r = run('@media (max-width:600px){.c:nth-child(3){display:none}}');
  verified(r);
  assert.deepEqual([at(r, '1/0/1', 500), at(r, '1/0/2', 500)], [[150, 150], null]);
  assert.deepEqual([at(r, '1/0/1', 800), at(r, '1/0/2', 800)], [[100, 100], [200, 100]]);
});

test('a hidden first row does not size the columns', () => {
  const r = run('thead{display:none}th:first-child{width:50%}');
  verified(r);
  assert.deepEqual(at(r, '1/0/0', 500), [0, 100]);
  const media = run('@media (max-width:600px){thead{display:none}}th:first-child{width:50%}');
  verified(media);
  assert.deepEqual([at(media, '1/0/0', 500), at(media, '1/0/0', 800)], [[0, 100], [0, 150]]);
});

test('rows left with different numbers of cells, or with none, stay Unknown', () => {
  for (const css of ['td.c:first-child{display:none}', '.c{display:none}', 'tr{display:none}', '.t{border-spacing:6px}tbody tr:first-child{display:none}']) assert.equal(run(css).status, 'unknown', css);
});

test('a row reads what its own row group sets: widths, heights and limits by custom properties', () => {
  const widths = run('thead tr{display:none}thead{--w:80px}tbody{--w:200px}.c:first-child{width:var(--w)}');
  verified(widths);
  assert.deepEqual(at(widths, '1/0/0', 500), [0, 200]);
  // Cells of different heights in a row, a row height, and a cell limit are not modeled: they were missed.
  for (const css of ['.t{--h:40px}tbody{--h:60px}.c{height:40px}td:first-child{height:var(--h)}', '.t{--h:auto}tbody{--h:70px}tr{height:var(--h)}', '.t{--h:none}tbody{--h:20px}td{max-width:var(--h)}'])
    assert.equal(run(css).status, 'unknown', css);
});
