// table-layout: fixed with % column widths (the first row's cells, border-box). Measured in Chromium, Firefox and
// WebKit (112 tables: a 300px or 100% table, border-spacing 0 or 4px, table padding 0 or 6px, cell padding 0 or 8px,
// columns 60/40%, 30%/auto, 50/50%/auto, 70/50%, 20/20%, 25%/100px/auto, 33.3/33.3/33.4%): a % column is that share
// of the table's content width less every border-spacing; auto columns split the rest equally; with no auto column
// the columns share it in proportion to their %, over or under 100%. The browsers differ only by rounding (1/64px in
// Chromium and WebKit, 1/60px in Firefox; at most 0.031px from the exact share).
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const cells = n => Array.from({length: n}, (_, i) => `<td class="c c${i}"><div class="k"></div></td>`).join('');
const html = n => `<table class="t"><tbody><tr>${cells(n)}</tr><tr>${cells(n)}</tr></tbody></table>`;
const run = (n, css) => analyzeHTML(html(n), {name: 'T', viewport: {min: 400, max: 800, height: {min: 300, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.t{table-layout:fixed;width:300px;border-collapse:separate;border-spacing:4px;border:1px solid #000}.c{padding:0 8px}.k{display:block;height:20px}${css}`});
const value = text => { const [n, d = '1'] = String(text).split('/'); return Number(n) / Number(d); };
const widths = (report, n) => Array.from({length: n}, (_, c) => value(report.sizes.find(s => s.path === `T/0/0/${c}` && s.rect).rect.inlineSize.constant));
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
// The content width less the spacings: 300 − 2 (border) − 3 × 4.
const avail = 300 - 2 - 3 * 4;
const close = (got, want) => assert.ok(got.every((g, i) => Math.abs(g - want[i]) < 1e-9), `${JSON.stringify(got)} vs ${JSON.stringify(want)}`);

test('% columns are their share of the content width less the spacings', () => {
  const r = run(2, '.c0{width:60%}.c1{width:40%}');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  close(widths(r, 2), [0.6 * avail, 0.4 * avail]);
});

test('an auto column beside a % column takes the rest; with no auto column, % over or under 100% share in proportion', () => {
  const auto = run(2, '.c0{width:30%}');
  assert.equal(auto.status, 'verified', JSON.stringify(unknowns(auto)));
  close(widths(auto, 2), [0.3 * avail, 0.7 * avail]);
  const over = run(2, '.c0{width:70%}.c1{width:50%}');
  close(widths(over, 2), [avail * 7 / 12, avail * 5 / 12]);
  const under = run(2, '.c0{width:20%}.c1{width:20%}');
  close(widths(under, 2), [avail / 2, avail / 2]);
});

test('what was not measured stays Unknown: % beside px, auto columns beside 100% or more, content-box cells', () => {
  for (const css of ['.c0{width:25%}.c1{width:100px}', '.c0{width:60%}.c1{width:40%}.c2{width:auto}', '.c0{width:60%;box-sizing:content-box}']) {
    const r = run(3, css);
    assert.equal(r.status, 'unknown', css);
  }
});
