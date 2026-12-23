import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// The engine parses a page's sheets once per text and hands each analysis its own copy (engine.mjs, parseSheets).
const page = css => html => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css, viewport: {min: 320, max: 900, height: {min: 600, max: 900}}});
const base = '*{margin:0}html,body{display:block}.a{display:block;height:20px}@media (min-width:600px){.a{height:30px}}';

test('the same sheets analysed again report the same, their CSS diagnostics included', () => {
  // (A misspelt property: an Unknown the parse reports through its diagnostic callback.)
  const run = page(`${base}.a{widht:10px}`);
  const first = run('<div class="a"></div>'), second = run('<div class="a"></div>');
  assert.ok(first.diagnostics.some(d => d.code === 'U_LAYOUT_CSS'));
  assert.deepEqual(second, first);
});

test('a rule attached to an element in one analysis does not reach the next analysis of the same sheets', () => {
  const run = page(base);
  const plain = run('<div class="a"></div><div class="b" style="display:block;height:5px"></div>');
  run('<div class="a" style="height:50px"></div><div class="b" style="display:block;height:5px"></div>');
  const again = run('<div class="a"></div><div class="b" style="display:block;height:5px"></div>');
  assert.ok(plain.sizes.some(row => row.box === '.a'));
  assert.deepEqual(again, plain);
});
