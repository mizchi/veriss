import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// font-synthesis lets a browser fake bold, oblique or small caps glyphs when the used face lacks them. Synthetic bold
// widens text in Firefox (by about 0.5px a glyph at 16px); oblique and bold leave the advances alone in Chromium and
// WebKit (e2e/layout-font-synthesis.spec.mjs). Text is measured only from a mapped font file, at a weight that file
// serves (a static file's own weight, or within a variable font's wght axis), in font-style and font-variant normal;
// where the page declares the family with @font-face, only where a declared face serves that weight (below). Then
// nothing is synthesized under any font-synthesis value, so the value does not change the measured geometry.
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
    for (const value of ['none', 'weight', 'style', 'small-caps', 'weight style', 'style weight small-caps', 'NONE', 'initial', 'inherit', 'unset', 'revert']) {
      for (const at of ['body', '.t']) {
        const r = page(`${at}{font-synthesis:${value}}`, weight);
        assert.equal(r.status, 'verified', `${weight} ${at} ${value} ${JSON.stringify(unknowns(r))}`);
        assert.deepEqual(rect(r), rect(base), `${weight} ${at} ${value}`);
      }
    }
  }
});

test('the font-synthesis longhands are accepted with auto and none', () => {
  for (const property of ['font-synthesis-weight', 'font-synthesis-style', 'font-synthesis-small-caps'])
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

// Found in review: a browser picks the face, its wght coordinate and whether to synthesize from the page's @font-face
// descriptors, not from the file. A face declared font-weight: 400 draws weight 700 as its 400 instance (Chromium,
// WebKit) or synthesized bold on it (Firefox); a static bold file declared with no weight is synthesized bold again in
// Firefox; a unicode-range that leaves a character out sends it to the next family.
const staticFile = fileURLToPath(new URL('../text-metrics/fixtures/roboto-bold-static.ttf', import.meta.url));
const both = await loadTextMetrics({fonts: {Roboto: {file}, RB: {file: staticFile, weight: 700}}});
const declared = ({family = 'Roboto', face = '', weight = 700, css = '', content = 'AVATAR office'} = {}) => analyzeHTML(`<html lang="en"><body><div class="t">${content}</div></body></html>`, both.resolveOptions({
  name: 'P', viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
  css: `${face}*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:${family};font-weight:${weight}}.t{font-size:16px;line-height:24px}${css}`,
  boxes: {'.t': {text: {font: {family, size: 16, lineHeight: 24, weight}, content}, wrap: 'one-line'}}}));
const src = 'src:url(f.woff2)';

test('text in an @font-face family is decided only where a declared face serves its weight and style', () => {
  const verified = [
    // A variable face with no weight descriptor serves its wght axis (measured: as with font-weight: 100 900).
    {face: `@font-face{font-family:Roboto;${src}}`},
    {face: `@font-face{font-family:Roboto;${src};font-weight:auto}`},
    {face: `@font-face{font-family:Roboto;${src};font-weight:100 900}`},
    {face: `@font-face{font-family:Roboto;${src};font-weight:700}`},
    {face: `@font-face{font-family:Roboto;${src};font-weight:bold}`},
    {face: `@font-face{font-family:Roboto;${src};font-weight:400}`, weight: 400},
    {face: `@font-face{font-family:Roboto;${src};font-weight:normal;font-style:normal}`, weight: 400},
    // Another weight of the family in a face of its own is not used.
    {face: `@font-face{font-family:Roboto;${src};font-weight:400}@font-face{font-family:Roboto;src:url(b.woff2);font-weight:700}`},
    {face: `@font-face{font-family:Roboto;${src};font-weight:100 900}@font-face{font-family:Roboto;src:url(i.woff2);font-style:italic;font-weight:100 900}`},
    {family: 'RB', face: `@font-face{font-family:RB;${src};font-weight:700}`},
    {family: 'RB', face: `@font-face{font-family:RB;${src};font-weight:600 800}`},
    {face: `@font-face{font-family:Roboto;${src};unicode-range:U+0-FF}`},
    {face: `@font-face{font-family:Roboto;${src};unicode-range:U+20, U+41-5A, U+6?}`, content: 'AVATAR office'},
    // A face of another family changes nothing.
    {face: `@font-face{font-family:Other;${src};font-weight:400}`},
  ];
  for (const c of verified) {
    const r = declared(c);
    assert.equal(r.status, 'verified', `${JSON.stringify(c)} ${JSON.stringify(unknowns(r))}`);
  }
  for (const syn of ['', 'body{font-synthesis:none}', 'body{font-synthesis-weight:none}']) {
    const unknown = [
      // 1b: the 400 instance (Chromium, WebKit) or synthesized bold (Firefox), not the measured wght 700.
      {face: `@font-face{font-family:Roboto;${src};font-weight:400}`},
      {face: `@font-face{font-family:Roboto;${src};font-weight:normal}`},
      {face: `@font-face{font-family:Roboto;${src};font-weight:100 600}`},
      // 1a: a static file with no weight descriptor is taken as 400 and synthesized bold in Firefox.
      {family: 'RB', face: `@font-face{font-family:RB;${src}}`},
      {family: 'RB', face: `@font-face{font-family:RB;${src};font-weight:400}`},
      // Only an italic face: the text is drawn in it.
      {face: `@font-face{font-family:Roboto;${src};font-style:italic}`},
      // Two faces serve the weight: which file draws which character is not modeled.
      {face: `@font-face{font-family:Roboto;${src};unicode-range:U+0-40}@font-face{font-family:Roboto;src:url(b.woff2);unicode-range:U+41-FF}`},
      // 3: characters outside the unicode-range fall back to the next family.
      {face: `@font-face{font-family:Roboto;${src};unicode-range:U+0-40}`},
      {face: `@font-face{font-family:Roboto;${src};unicode-range:U+41-5A}`},
      // Descriptors the analysis cannot read, or a face only under a condition.
      {face: `@font-face{font-family:Roboto;${src};font-weight:var(--w)}`},
      {face: `@font-face{font-family:Roboto;${src};unicode-range:latin}`},
      {face: `@media (min-width: 600px){@font-face{font-family:Roboto;${src}}}`},
    ];
    for (const c of unknown) {
      const r = declared({...c, css: syn});
      assert.equal(r.status, 'unknown', `${syn} ${JSON.stringify(c)}`);
      assert.ok(unknowns(r).some(m => /@font-face/.test(m)), `${syn} ${JSON.stringify(c)} ${JSON.stringify(unknowns(r))}`);
    }
  }
});

test('font-synthesis: position is dropped by Chromium and WebKit: Unknown', () => {
  for (const css of ['body{font-synthesis:position}', 'body{font-synthesis:weight position}', ':root{--s:style position}body{font-synthesis:var(--s)}']) {
    const r = page(css);
    assert.equal(r.status, 'unknown', css);
    assert.ok(unknowns(r).some(m => /font-synthesis/.test(m)), `${css} ${JSON.stringify(unknowns(r))}`);
  }
  // The longhand acts on font-variant-position only, which is not modeled: ignored.
  assert.equal(page('body{font-synthesis-position:none}').status, 'verified');
});

// Found in review: bold text from 14pt counts as large (3:1), but under font-synthesis-weight: none a face with no bold
// draws it regular, which needs 4.5:1.
test('weight does not make text large under font-synthesis-weight: none', () => {
  const contrast = (synthesis, weight, color = '#888', size = 19) => analyzeHTML('<html lang="en"><body><main class="page"><p class="t">Low contrast text</p></main></body></html>', {name: 'P', viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, accessibility: true,
    css: `@font-face{font-family:Only400;src:url(only400.woff2);font-weight:400}*{box-sizing:border-box;margin:0;padding:0}html,body,.page{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.page{background:#fff}.t{font-family:Only400,sans-serif;font-weight:${weight};font-size:${size}px;line-height:24px;${synthesis}color:${color};height:24px;overflow:hidden;white-space:nowrap}`,
    boxes: {'.t': {minInlineSize: 0, overflow: 'clip', overflowBlock: 'clip'}}});
  const codes = r => r.diagnostics.filter(d => d.severity !== 'info').map(d => d.code);
  // #888 on white: 3.54:1, between 3:1 (large) and 4.5:1.
  assert.equal(contrast('', 700).status, 'verified');
  for (const synthesis of ['font-synthesis:none;', 'font-synthesis-weight:none;', 'font-synthesis:style;']) {
    const r = contrast(synthesis, 700);
    assert.equal(r.status, 'unknown', synthesis);
    assert.ok(codes(r).includes('U_A11Y_CONTRAST'), `${synthesis} ${JSON.stringify(codes(r))}`);
    // Below 3:1 it fails either way; at 4.5:1 it passes either way; from 24px it is large by size.
    assert.ok(codes(contrast(synthesis, 700, '#aaa')).includes('E_A11Y_CONTRAST'), synthesis);
    assert.equal(contrast(synthesis, 700, '#666').status, 'verified', synthesis);
    assert.equal(contrast(synthesis, 700, '#888', 24).status, 'verified', synthesis);
  }
  assert.equal(contrast('font-synthesis:weight;', 700).status, 'verified');
});

// Found in re-review: other descriptors change the face a browser draws the text in, or its metrics, and a descriptor
// given twice takes its last occurrence.
test('a face of the measured family that stretches, scales, varies or sets features is Unknown', () => {
  for (const descriptor of ['font-stretch:75%', 'font-stretch:condensed', 'font-stretch:75% 125%', 'font-width:75%', 'size-adjust:150%', 'ascent-override:90%', 'descent-override:10%', 'line-gap-override:0%',
    'font-variation-settings:"wght" 900', 'font-feature-settings:"kern" 0']) {
    for (const weight of [400, 700]) {
      const r = declared({face: `@font-face{font-family:Roboto;${src};${descriptor}}`, weight});
      assert.equal(r.status, 'unknown', `${descriptor} ${weight}`);
      assert.ok(unknowns(r).some(m => /@font-face/.test(m)), `${descriptor} ${JSON.stringify(unknowns(r))}`);
    }
  }
  // A condensed face that covers the weight beside a normal-width one that does not: browsers take the normal width.
  assert.equal(declared({face: `@font-face{font-family:Roboto;${src};font-stretch:75%;font-weight:100 900}@font-face{font-family:Roboto;src:url(n.woff2);font-weight:400}`}).status, 'unknown');
  for (const descriptor of ['font-stretch:normal', 'font-stretch:100%', 'font-stretch:auto', 'size-adjust:100%', 'font-variation-settings:normal', 'font-feature-settings:normal', 'ascent-override:normal'])
    assert.equal(declared({face: `@font-face{font-family:Roboto;${src};${descriptor}}`}).status, 'verified', descriptor);
});

test('a descriptor given twice in one @font-face takes its last occurrence', () => {
  assert.equal(declared({face: `@font-face{font-family:Roboto;${src};font-weight:100 900;font-weight:400}`}).status, 'unknown');
  assert.equal(declared({face: `@font-face{font-family:Roboto;${src};font-weight:400;font-weight:100 900}`}).status, 'verified');
  assert.equal(declared({face: `@font-face{font-family:Roboto;${src};unicode-range:U+0-FF;unicode-range:U+0-40}`}).status, 'unknown');
  assert.equal(declared({face: `@font-face{font-family:Roboto;${src};unicode-range:U+0-40;unicode-range:U+0-FF}`}).status, 'verified');
  // The family: the face is Roboto's only when Roboto comes last.
  assert.equal(declared({face: `@font-face{font-family:Other;font-family:Roboto;${src};font-weight:400}`}).status, 'unknown');
  assert.equal(declared({face: `@font-face{font-family:Roboto;font-family:Other;${src};font-weight:400}`}).status, 'verified');
  // !important makes a descriptor invalid: browsers drop it (the face keeps auto).
  assert.equal(declared({face: `@font-face{font-family:Roboto;${src};font-weight:400 !important}`}).status, 'verified');
  // An escaped family name is the family it spells.
  assert.equal(declared({face: `@font-face{font-family:Robot\\6F;${src};font-weight:400}`}).status, 'unknown');
  assert.equal(declared({face: `@font-face{font-family:Robot\\6F;${src}}`}).status, 'verified');
  // The same face twice is one face.
  assert.equal(declared({face: `@font-face{font-family:Roboto;${src}}@font-face{font-family:Roboto;${src}}`}).status, 'verified');
});
