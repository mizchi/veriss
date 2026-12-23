// An element name the box tree cannot carry (a prefix as in Office's <o:p>, or _ and . in the name) made analyzeHTML throw
// "Invalid box tree node" (#129). The element is not modeled: Unknown where the layout reaches it, like a foreign element.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const run = (inner, css = '') => analyzeHTML(`<main>${inner}</main>`, {name: 'names', css: `main{display:block}${css}`,
  viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});

test('an element name with a prefix, _ or . is Unknown, not a thrown error', () => {
  for (const name of ['x:y', 'o:p', 'a_b', 'x.y']) {
    const r = run(`<${name}></${name}>`);
    assert.equal(r.status, 'unknown', name);
    assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_HTML' && d.message.includes(name)), `${name}: ${r.diagnostics.map(d => d.message).join(' | ')}`);
  }
});

test('such an element inside a subtree that is not rendered leaves the page decided', () => {
  assert.equal(run('<div class="gone"><o:p></o:p></div>', '.gone{display:none}').status, 'verified');
});
