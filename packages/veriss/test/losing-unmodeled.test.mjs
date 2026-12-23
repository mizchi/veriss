// A declaration the analysis does not model makes the layout Unknown only where it applies: where it loses the cascade
// for its property (a later or more important declaration of the same property wins), the browser never uses it, so
// it must not make the report Unknown.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const run = (css, html = '<div class="a"></div>') => analyzeHTML(`<html lang="en"><body>${html}</body></html>`,
  {name: 'P', css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.a{height:20px}${css}`, viewport: {min: 320, max: 1200, height: {min: 300, max: 900}}});
const unknown = report => report.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`);

test('an unsupported contain that loses to a later !important contain: none is not Unknown', () => {
  const r = run('.a{contain:size style}.a{contain:none !important}');
  assert.deepEqual(unknown(r), []);
  assert.equal(r.status, 'verified');
});

test('the unsupported declaration still makes the layout Unknown where it wins', () => {
  for (const css of ['.a{contain:none}.a{contain:size style}', '.a{contain:none !important}.a{contain:size style !important}', '.a.a{contain:size}.a{contain:none}', '.a{contain:none;contain:size}']) {
    const r = run(css);
    assert.equal(r.status, 'unknown', css);
    assert.ok(unknown(r).some(m => /contain: size/.test(m)), `${css}: ${unknown(r)}`);
  }
});

test('a losing unsupported declaration is dropped for any property, not only contain', () => {
  for (const css of [
    '.a{clip-path:circle(40%) circle(20%)}.a{clip-path:none}',
    '.a.a{clip-path:circle(40%) circle(20%)}.a{clip-path:none !important}',
    '.a{mix-blend-mode:multiply}.a{mix-blend-mode:normal}',
    '.a{contain:size;contain:none}',
  ]) assert.deepEqual(unknown(run(css)), [], css);
  // And where it wins, each is still Unknown.
  // (clip-path: circle(40%) only paints, so it is no reason for the layout; a value the browser drops stays Unknown.)
  for (const css of ['.a{clip-path:none}.a{clip-path:circle(40%) circle(20%)}', '.a{mix-blend-mode:normal}.a{mix-blend-mode:multiply}'])
    assert.equal(run(css).status, 'unknown', css);
});

test('the style attribute takes part: it beats an unsupported declaration from a selector, and !important beats it', () => {
  assert.deepEqual(unknown(run('.a{contain:size}', '<div class="a" style="contain:none"></div>')), []);
  assert.equal(run('.a{contain:size !important}', '<div class="a" style="contain:none"></div>').status, 'unknown');
  assert.deepEqual(unknown(run('.a{contain:none !important}', '<div class="a" style="contain:size"></div>')), []);
  // An unsupported declaration only in the style attribute still applies.
  assert.equal(run('', '<div class="a" style="contain:size"></div>').status, 'unknown');
  assert.equal(run('.a{contain:none}', '<div class="a" style="contain:size"></div>').status, 'unknown');
});

test('a declaration of another property (a shorthand or a different longhand) does not hide an unsupported one', () => {
  // contain-intrinsic-size is a different property: contain: size still applies.
  assert.equal(run('.a{contain:size}.a{contain-intrinsic-size:none}').status, 'unknown');
});
