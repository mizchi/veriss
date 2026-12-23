import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// checkDoctype: the HTML is the document as it is served. Without a doctype the browsers render it in quirks mode,
// which the analysis does not model (it lays everything out in standards mode). Measured in Chromium, Firefox and
// WebKit, also for a document written into an about:blank iframe with document.open/write/close: with
// `body{height:100%}` and a 20px child, body is 20px tall with `<!doctype html>` and 250px (the viewport) without one.
const css = 'html,body{display:block;margin:0}.k{display:block;height:20px}';
const run = (html, extra = {}) => analyzeHTML(html, {name: 'P', css, viewport: {min: 300, max: 300, height: {min: 250, max: 250}}, ...extra});
const codes = r => r.diagnostics.map(d => d.code);

test('checkDoctype: a document without a doctype is in quirks mode, a declaration violation', () => {
  const r = run('<html lang="en"><body><div class="k"></div></body></html>', {checkDoctype: true});
  assert.ok(codes(r).includes('E_HTML_QUIRKS_MODE'), codes(r).join());
  assert.equal(r.status, 'violated');
});

test('checkDoctype: a legacy doctype (quirks or limited-quirks mode) is reported too', () => {
  const r = run('<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN"><html lang="en"><body><div class="k"></div></body></html>', {checkDoctype: true});
  assert.ok(codes(r).includes('E_HTML_QUIRKS_MODE'), codes(r).join());
});

test('checkDoctype: <!doctype html> (any case) is standards mode', () => {
  for (const dt of ['<!doctype html>', '<!DOCTYPE html>', '<!DOCTYPE HTML>\n']) {
    const r = run(`${dt}<html lang="en"><body><div class="k"></div></body></html>`, {checkDoctype: true});
    assert.deepEqual(codes(r).filter(c => c === 'E_HTML_QUIRKS_MODE'), [], dt);
    assert.equal(r.status, 'verified', dt);
  }
});

test('without checkDoctype an html root without a doctype is analysed as a standards-mode page, as before', () => {
  const r = run('<html lang="en"><body><div class="k"></div></body></html>');
  assert.equal(r.status, 'verified');
});

test('checkDoctype on a body or fragment root (not a whole document) checks nothing', () => {
  assert.equal(run('<body lang="en"><div class="k"></div></body>', {checkDoctype: true}).status, 'verified');
  assert.throws(() => run('<html lang="en"><body></body></html>', {checkDoctype: 'yes'}), /checkDoctype/);
});
