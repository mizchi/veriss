import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// experimental_plugin: caller-supplied knowledge the markup cannot carry. Unstable: its shape may change in any release.
// customElements: {tag: 'light'} says an autonomous custom element renders its own children (no shadow root), so it is
// laid out as an element with no UA style: inline by default, what its CSS says otherwise. Measured in Chromium,
// Firefox and WebKit: such an element gives the same boxes as a span (default display) and as a div (display: block,
// display: flex), undefined or defined without a shadow root.
const run = (inner, css, extra = {}) => analyzeHTML(`<html lang="en"><body>${inner}<div class="p"></div></body></html>`, {name: 'P', css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.p{height:10px}.k{width:40px;height:20px}${css}`, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, ...extra});
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`);
const size = (r, box, vw = 500) => { const s = r.sizes.find(s => s.box === box && s.rect && s.range.min <= vw && vw <= s.range.max); const v = a => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c)); return s && [v(s.rect.inlineSize), v(s.rect.blockSize)]; };
const plugin = {experimental_plugin: [{name: 'widgets', customElements: {'x-widget': 'light'}}]};

test('without a plugin a custom element is Unknown (its rendering is not in the markup)', () => {
  assert.ok(unknowns(run('<x-widget class="w"><div class="k"></div></x-widget>', '.w{display:block}')).some(u => /U_LAYOUT_ELEMENT .*x-widget/.test(u)));
});

for (const [name, css] of [['display: block', '.w{display:block;padding:4px;border:2px solid}'], ['display: flex', '.w{display:flex;column-gap:5px}']])
  test(`a light custom element is laid out as a div would be: ${name}`, () => {
    const kids = '<div class="k"></div><div class="k"></div>';
    const a = run(`<x-widget class="w">${kids}</x-widget>`, css, plugin), b = run(`<div class="w">${kids}</div>`, css);
    assert.deepEqual(unknowns(b), []);
    assert.deepEqual(unknowns(a), []);
    assert.equal(a.status, b.status);
    for (const box of ['.w', '.p']) assert.deepEqual(size(a, box), size(b, box));
  });

test('a custom element the plugin does not name stays Unknown', () => {
  assert.ok(unknowns(run('<x-other class="w"><div class="k"></div></x-other>', '.w{display:block}', plugin)).some(u => /x-other/.test(u)));
});

test('experimental_plugin is validated', () => {
  // (A custom element name with . or _ is valid HTML, but the box tree carries only [a-z0-9-]: declaring one could never
  // take effect, so it is refused.)
  for (const bad of [{}, [{customElements: {'x-a': 'light'}}], [{name: 'p', customElements: {'x.foo-widget': 'light'}}], [{name: 'p', customElements: {'x_widget-a': 'light'}}], [{name: 'p', customElements: {div: 'light'}}], [{name: 'p', customElements: {'x-a': 'shadow'}}], [{name: 'p', other: 1}]])
    assert.throws(() => run('', '', {experimental_plugin: bad}), /experimental_plugin/);
});

test('a light custom element with no display is inline, as a span is', () => {
  const a = run('<div class="t"><x-widget class="w"><i class="k"></i></x-widget></div>', '.t{width:100px}', plugin), b = run('<div class="t"><span class="w"><i class="k"></i></span></div>', '.t{width:100px}');
  assert.equal(a.status, b.status);
  assert.deepEqual(unknowns(a).map(u => u.replace(/x-widget/g, 'span')), unknowns(b));
});
