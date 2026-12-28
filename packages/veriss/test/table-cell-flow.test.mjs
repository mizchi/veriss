// What a table cell holds is laid out as in any block container: the vertical margins of its children collapse, and an
// inline-level box sits on its line. Compared with three browsers in e2e/layout-table-cell-flow.spec.mjs (checklist I70).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.ts';
import {loadTextMetrics} from '../src/text-node.ts';

const css = '*{margin:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400}.t{border-spacing:0;table-layout:fixed;width:400px}.c{padding:10px;vertical-align:top;font-size:14px;line-height:20px}.k{height:20px}.tall{height:70px}.my{margin:8px 0 12px}';
const pill = '<span class="pill">Blocked</span>', k = '<div class="k"></div>';
const metrics = await loadTextMetrics({fonts: {Roboto: {file: fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}}});
const contract = {text: {font: {family: 'Roboto', size: 14, lineHeight: 20, weight: 400}, content: 'Blocked'}, wrap: 'one-line'};
const run = (first, second, extra = '', boxes) => analyzeHTML(`<html lang="en"><body><table class="t" aria-label="t"><tbody><tr><td class="c">${first}</td><td class="c">${second}</td></tr></tbody></table></body></html>`,
  metrics.resolveOptions({name: 'P', css: css + extra, block: true, boxes, viewport: {min: 500, max: 500, height: {min: 600, max: 600}}}));
const top = (report, path) => { const found = report.sizes.find(s => s.path === `P/0/0/0/0/${path}`); assert.ok(found?.rect, `${path} is decided`); return Number(found.rect.blockStart.constant); };
const height = (report, path) => Number(report.sizes.find(s => s.path === `P/0/0/0/0/${path}`).rect.blockSize.constant);
const verified = report => assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics.map(d => d.message)));

test('the margins of the blocks in a cell collapse, inside the cell', () => {
  const siblings = run('<div class="k my"></div><div class="k my"></div>', '');
  verified(siblings);
  assert.equal(top(siblings, '0/0'), 18);
  assert.equal(top(siblings, '0/1'), 50); // 12px between them, not 20px
  assert.equal(height(siblings, '0'), 92);
  const nested = run('<div><div class="k my"></div></div>', '');
  verified(nested);
  assert.equal(top(nested, '0/0'), 18); // through the div, not out of the cell
  assert.equal(height(nested, '0/0'), 20);
});

test('an inline-level box in a cell sits on its line', () => {
  for (const [display, css] of [['inline-block', '.pill{display:inline-block;padding:6px 10px}'], ['after a block', '.pill{display:inline-block;padding:6px 10px}']]) {
    const after = display === 'after a block', report = run((after ? k : '') + pill, '', css, {'.pill': contract});
    verified(report);
    assert.equal(top(report, after ? '0/1' : '0/0'), after ? 30 : 10, display);
    assert.equal(height(report, '0'), after ? 72 : 52, display);
  }
  assert.equal(run('<span class="k"></span>', '').status, 'unknown');
});

test('cells aligned by their baselines: only a stack of empty blocks has its baseline at its bottom', () => {
  const baseline = '.c{vertical-align:baseline}', tall = '<div class="tall"></div>';
  const empty = run(k, tall, baseline);
  verified(empty);
  assert.equal(top(empty, '0/0'), 60);
  // A margin, or a line of text in a box of a px height, moves the baseline: it was missed.
  assert.equal(run('<div class="k my"></div>', tall, baseline).status, 'unknown');
  assert.equal(run('<div class="k x">Blocked</div>', tall, baseline, {'.x': contract}).status, 'unknown');
  assert.equal(run('<div class="k"><p class="x">Blocked</p></div>', tall, baseline, {'.x': contract}).status, 'unknown');
  for (const css of ['.k{width:40px}.k::before{content:"x"}', '.k{min-height:50px}', '.k{max-height:15px}', '.k{display:list-item}']) assert.equal(run(k, tall, baseline + css).status, 'unknown', css);
  assert.equal(run('<div class="k" style="display:flex"><i style="display:block;height:5px"></i></div>', tall, baseline).status, 'unknown');
});

test('margins stay inside a box that is a formatting context of its own', () => {
  const held = '<div class="outer"><div class="k my"></div></div>';
  for (const css of ['container-type:inline-size', 'align-content:center', 'contain:content']) {
    const report = run(held, '', `.outer{${css}}`);
    verified(report);
    assert.deepEqual([top(report, '0/0'), height(report, '0/0')], [10, 40], css);
  }
  // Whether the bottom margin goes out through a minimum height depends on whether that height is the larger one.
  assert.equal(run(held, '', '.outer{min-height:100px}').status, 'unknown');
  verified(run('<div class="outer"><div class="k"></div></div>', '', '.outer{min-height:100px}'));
});

test('generated text in a row makes a cell of its own', () => {
  assert.equal(run(k, k, 'tr::before{content:"x"}').status, 'unknown');
});
