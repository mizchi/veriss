import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// text-rendering: optimizeLegibility and geometricPrecision turn on kerning and ligatures, which the shaping of the
// text metrics already applies (as the browsers do under auto): the same widths and heights in Chromium, Firefox and
// WebKit (e2e/layout-text-rendering.spec.mjs). optimizeSpeed turns them off in Chromium and WebKit: Unknown.
const file = fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file}, JP: {file: fileURLToPath(new URL('../text-metrics/fixtures/japanese-variable.ttf', import.meta.url))}}});
const run = value => analyzeHTML('<html lang="en"><body><div class="t">AVATAR office</div></body></html>', metrics.resolveOptions({
  name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
  css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}.t{font-size:16px;line-height:24px;text-rendering:${value}}`,
  boxes: {'.t': {text: {font: {family: 'Roboto', size: 16, lineHeight: 24, weight: 400}, content: 'AVATAR office'}, wrap: 'one-line'}}}));
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const rect = r => r.sizes.filter(s => s.box === '.t' && s.rect).map(s => JSON.stringify(s.rect));

test('optimizeLegibility and geometricPrecision lay the text out as auto does', () => {
  const auto = run('auto');
  assert.equal(auto.status, 'verified', JSON.stringify(unknowns(auto)));
  for (const value of ['optimizeLegibility', 'optimizelegibility', 'geometricPrecision']) {
    const r = run(value);
    assert.equal(r.status, 'verified', `${value} ${JSON.stringify(unknowns(r))}`);
    assert.deepEqual(rect(r), rect(auto));
  }
});

test('optimizeSpeed, which turns kerning and ligatures off, stays Unknown', () => {
  const r = run('optimizeSpeed');
  assert.equal(r.status, 'unknown');
  assert.ok(unknowns(r).some(m => /text-rendering/.test(m)), JSON.stringify(unknowns(r)));
});

test('optimizeLegibility on text outside Latin, Arabic and Hebrew is Unknown (WebKit widens CJK text under it)', () => {
  const page = (value, text, family = 'Roboto') => analyzeHTML(`<html lang="en"><body><div class="t">${text}</div></body></html>`, metrics.resolveOptions({
    name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
    css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:${family};font-weight:400;text-rendering:${value}}.t{font-size:16px;line-height:24px}`,
    boxes: {'.t': {text: {font: {family, size: 16, lineHeight: 24, weight: 400}, content: text}, wrap: 'one-line'}}}));
  // Inherited from body.
  assert.equal(page('optimizeLegibility', 'Save, "changes"').status, 'verified');
  assert.equal(page('auto', '日本語です。', 'JP').status, 'verified');
  const cjk = page('optimizeLegibility', '日本語です。', 'JP');
  assert.equal(cjk.status, 'unknown');
  assert.ok(unknowns(cjk).some(m => /optimizeLegibility/.test(m)), JSON.stringify(unknowns(cjk)));
  // geometricPrecision measured the same everywhere.
  assert.equal(page('geometricPrecision', '日本語です。', 'JP').status, 'verified');
});
