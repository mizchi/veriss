import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.ts';

// The min-content contribution of a control or an image with a percentage width: its padding and border (14px here).
// Measured in Chromium, Firefox and WebKit (e2e/layout-percentage-control-minimum.spec.mjs).
const run = (inner, css = '') => analyzeHTML(`<html lang="en"><body><div class="g"><div class="i">${inner}</div></div></body></html>`, {name: 'P', block: true, viewport: {min: 200, max: 800, height: {min: 600, max: 600}},
  css: `*{margin:0;box-sizing:border-box}.g{display:grid;grid-template-columns:1fr;width:10px}.c{display:block;width:100%;height:20px;padding:3px 5px;border:2px solid;font:14px/20px serif}.w{height:5px;width:60px}${css}`});
const column = report => { const row = report.sizes.find(s => s.box === '.i' && s.rect); return row ? Number(row.rect.inlineSize.constant) : null; };
const text = '<input class="c" aria-label="a">', area = '<textarea class="c" aria-label="a"></textarea>', select = '<select class="c" aria-label="a"><option>a long option</option></select>', img = '<img class="c" src="a.png" alt="a">';

test('a text field or an image with a percentage width adds only its padding and border to a 1fr column', () => {
  for (const inner of [text, '<input class="c" type="search" aria-label="a">', '<input class="c" type="email" aria-label="a">', area, img])
    for (const parent of ['', '.i{display:flex;flex-direction:column}']) assert.equal(column(run(inner, parent)), 14, inner + parent);
  assert.equal(column(run(text, '.c{width:min(30px,100%)}')), 14);
  assert.equal(column(run(text, '.c{min-width:40px}')), 40);
  assert.equal(column(run(img, '.c{width:200px;max-width:100%}')), 14);
  assert.equal(column(run(text, '.i{display:grid}')), 14);
  assert.equal(column(run(img, '.i{display:grid}')), 14);
});

test('a select adds at most its padding and border: known beside a wider box, or without its native look', () => {
  assert.equal(column(run(select + '<div class="w"></div>')), 60);
  assert.equal(column(run(select + '<div class="w"></div>', '.i{display:flex;flex-direction:column}')), 60);
  assert.equal(column(run(select, '.c{appearance:none}')), 14);
  assert.equal(column(run(select)), null);
  assert.equal(column(run(`<div>${select}</div><div class="w"></div>`, '.w{width:13px}')), null);
});

test('where the browsers differ, the column stays Unknown', () => {
  for (const [inner, css] of [['<img class="c" alt="a">', ''], ['<img class="c" alt="a" src="">', ''], [text, '.c{width:calc(50% + 30px)}'], [text, '.c{width:max(50%,30px)}'], [text, '.c{aspect-ratio:2}'], [text, '.c{width:auto}'], [text, '.c{width:auto;max-width:100%}'],
    ['<input class="c" type="date" aria-label="a">', ''], ['<input class="c" type="checkbox" aria-label="a">', ''], ['<input class="c" type="range" aria-label="a">', ''], [area, '.i{display:grid}'], [text, '.i{display:grid}.c{overflow:hidden}']])
    assert.equal(column(run(inner, css)), null, inner + css);
});
