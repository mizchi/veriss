import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// experimental_rules (EXPERIMENTAL, UNSTABLE): the caller turns rules off by code. A finding of a rule that is off is
// not dropped: it moves to report.suppressed, and the status is decided without it. Unknowns (U_*) and assumptions
// cannot be turned off: that would make "not checked" read as "passed".
const html = '<html lang="en"><body><img class="i" src="/a.png" width="10"></body></html>';
const css = 'html,body{display:block;margin:0}.i{display:block}';
const run = extra => analyzeHTML(html, {name: 'P', css, images: {'/a.png': {width: 10, height: 10}}, viewport: {min: 300, max: 300, height: {min: 250, max: 250}}, ...extra});
const codes = rows => (rows ?? []).map(d => d.code);

test('without experimental_rules the finding is reported', () => {
  const r = run({});
  assert.ok(codes(r.diagnostics).includes('E_LAYOUT_IMAGE_UNRESERVED'), codes(r.diagnostics).join());
  assert.equal(r.status, 'violated');
});

test('a rule turned off moves its findings to report.suppressed and out of the status', () => {
  const r = run({experimental_rules: {E_LAYOUT_IMAGE_UNRESERVED: 'off'}});
  assert.ok(!codes(r.diagnostics).includes('E_LAYOUT_IMAGE_UNRESERVED'));
  assert.deepEqual([...new Set(codes(r.suppressed))], ['E_LAYOUT_IMAGE_UNRESERVED']);
  assert.equal(r.suppressed[0].from, 'diagnostics');
  assert.equal(r.status, 'verified');
  assert.equal(r.ok, true);
});

test('warnings of a rule turned off are suppressed too', () => {
  const page = '<html lang="en"><body><div class="w"><div class="k"></div></div></body></html>';
  const base = {name: 'P', css: 'html,body,.w,.k{display:block;margin:0}.w{height:50%}.k{height:20px}', viewport: {min: 300, max: 300, height: {min: 250, max: 250}}};
  const warned = analyzeHTML(page, base);
  assert.ok(codes(warned.layoutWarnings).includes('W_LAYOUT_DECLARATION_INERT'), codes(warned.layoutWarnings).join());
  const r = analyzeHTML(page, {...base, experimental_rules: {W_LAYOUT_DECLARATION_INERT: 'off'}});
  assert.ok(!codes(r.layoutWarnings).includes('W_LAYOUT_DECLARATION_INERT'));
  assert.ok(r.suppressed.some(s => s.code === 'W_LAYOUT_DECLARATION_INERT' && s.from === 'layoutWarnings'));
});

test('experimental_rules is validated: only off, only E_ and W_ codes', () => {
  for (const bad of [[], 'off', {E_LAYOUT_IMAGE_SIZE_UNDECLARED: 'warning'}, {U_LAYOUT_CSS: 'off'}, {ASSUMPTION: 'off'}, {'not a code': 'off'}])
    assert.throws(() => run({experimental_rules: bad}), /experimental_rules/, JSON.stringify(bad));
});
