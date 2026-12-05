import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// font-synthesis lets a browser fake bold, oblique, small caps or sub/superscript glyphs when the used face lacks them.
// Synthetic bold widens text in Firefox (by about 0.5px a glyph at 16px), oblique and bold leave the advances alone in
// Chromium and WebKit (e2e/layout-font-synthesis.spec.mjs). Text is measured only from a mapped font file, at a weight
// that file serves (a static file's own weight, or within a variable font's wght axis), in font-style and font-variant
// normal: nothing is synthesized under any font-synthesis value, so the value does not change the measured geometry.
const file = fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const metrics = await loadTextMetrics({fonts: {Roboto: {file}}});
const page = (css, weight = 400) => analyzeHTML('<html lang="en"><body><div class="t">AVATAR office</div></body></html>', metrics.resolveOptions({
  name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
  css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:${weight}}.t{font-size:16px;line-height:24px}${css}`,
  boxes: {'.t': {text: {font: {family: 'Roboto', size: 16, lineHeight: 24, weight}, content: 'AVATAR office'}, wrap: 'one-line'}}}));
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const rect = r => r.sizes.filter(s => s.box === '.t' && s.rect).map(s => JSON.stringify(s.rect));

test('font-synthesis does not change text measured from a face that serves its weight and style', () => {
  for (const weight of [400, 700]) {
    const base = page('', weight);
    assert.equal(base.status, 'verified', JSON.stringify(unknowns(base)));
    for (const value of ['none', 'weight', 'style', 'small-caps', 'position', 'weight style', 'style weight small-caps position', 'NONE', 'initial', 'inherit', 'unset', 'revert']) {
      for (const at of ['body', '.t']) {
        const r = page(`${at}{font-synthesis:${value}}`, weight);
        assert.equal(r.status, 'verified', `${weight} ${at} ${value} ${JSON.stringify(unknowns(r))}`);
        assert.deepEqual(rect(r), rect(base), `${weight} ${at} ${value}`);
      }
    }
  }
});

test('the font-synthesis longhands are accepted with auto and none', () => {
  for (const property of ['font-synthesis-weight', 'font-synthesis-style', 'font-synthesis-small-caps', 'font-synthesis-position'])
    for (const value of ['auto', 'none']) {
      const r = page(`body{${property}:${value}}`);
      assert.equal(r.status, 'verified', `${property}: ${value} ${JSON.stringify(unknowns(r))}`);
    }
});

test('an invalid font-synthesis stays Unknown', () => {
  for (const css of ['body{font-synthesis:bold}', 'body{font-synthesis:weight weight}', 'body{font-synthesis:none weight}', 'body{font-synthesis:auto}', 'body{font-synthesis:auto weight}', 'body{font-synthesis-weight:weight}', 'body{font-synthesis:}']) {
    const r = page(css);
    assert.equal(r.status, 'unknown', css);
    assert.ok(unknowns(r).some(m => /font-synthesis/.test(m)), `${css} ${JSON.stringify(unknowns(r))}`);
  }
});

test('font-synthesis given by var() is checked once substituted', () => {
  assert.equal(page(':root{--s:none}body{font-synthesis:var(--s)}').status, 'verified');
  assert.equal(page('body{font-synthesis:var(--nope, weight style)}').status, 'verified');
  assert.equal(page(':root{--s:bold}body{font-synthesis:var(--s)}').status, 'unknown');
});

// What font-synthesis would act on stays outside the model whatever its value: a weight the file does not serve, an
// italic or oblique style, small caps.
test('text that a browser would synthesize stays outside the model under any font-synthesis', () => {
  // Roboto's wght axis is 100..900: 950 would be synthesized (or clamped), and the text metrics refuse it.
  assert.throws(() => page('body{font-synthesis:none}', 950), /wght axis/);
  for (const value of ['auto', 'none', 'weight', 'style', 'small-caps'])
    for (const css of ['.t{font-style:italic}', '.t{font-style:oblique}', '.t{font-variant:small-caps}', '.t{font-variant-position:super}']) {
      const r = page(`body{font-synthesis:${value}}${css}`);
      assert.equal(r.status, 'unknown', `${value} ${css}`);
    }
});
