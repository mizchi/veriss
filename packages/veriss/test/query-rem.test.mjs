import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// Query lengths in rem and em. In a media query both are the browser's initial font size, 16px (F125, measured in
// Chromium, Firefox and WebKit: the root font-size the page sets does not move them). In a container query rem is the
// root element's font size (CSS Containment 3: relative units of the condition resolve as in the query container's
// computed values); em, the container's own, is not modeled. Both rest on the user's default font size (the
// defaultFontSize assumption) unless the root sets a px font-size; without either they stay Unknown.
const run = (css, root = '', extra = {defaultFontSize: 16}) => analyzeHTML('<html lang="en"><body><main class="doc"><div class="g"><div class="a"></div><div class="b"></div></div></main></body></html>', {
  name: 'P', viewport: {min: 320, max: 1200, height: {min: 600, max: 900}},
  css: `${root}body{margin:0}.doc{display:block;max-width:800px}.g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.a,.b{height:20px}${css}`, ...extra});
const value = (a, vw) => Number(String(a.coefficient).split('/').reduce((p, c) => p / c)) * vw + Number(String(a.constant).split('/').reduce((p, c) => p / c));
const widthOf = (r, box, vw) => { const s = r.sizes.find(s => s.box === box && s.rect && s.range.min <= vw && vw <= s.range.max); return s && Math.round(value(s.rect.inlineSize, vw) * 1e6) / 1e6; };
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);
const two = '{.g{grid-template-columns:repeat(2,minmax(0,1fr))}}';

test('a container query in rem flips at the root font size times the length', () => {
  const r = run(`.doc{container:doc / inline-size}@container doc (max-width: 34rem)${two}`);
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  // 34rem = 544px: two columns up to a 544px container, four above.
  assert.equal(widthOf(r, '.a', 544), 272);
  assert.equal(widthOf(r, '.a', 545), 545 / 4);
});

test('with a 10px root, the container query rem is 10px', () => {
  const r = run(`.doc{container:doc / inline-size}@container doc (width <= 34rem)${two}`, 'html{font-size:10px}');
  assert.equal(r.status, 'verified', JSON.stringify(unknowns(r)));
  assert.equal(widthOf(r, '.a', 340), 170);
  assert.equal(widthOf(r, '.a', 341), 341 / 4);
});

test('a media query in rem or em is 16px a unit, whatever the root font size', () => {
  for (const unit of ['rem', 'em']) {
    const r = run(`@media (max-width: 34${unit})${two}`, 'html{font-size:10px}');
    assert.equal(r.status, 'verified', `${unit} ${JSON.stringify(unknowns(r))}`);
    assert.equal(widthOf(r, '.a', 544), 272);
    assert.equal(widthOf(r, '.a', 545), 545 / 4);
  }
});

test('em in a container query stays Unknown', () => {
  assert.equal(run(`.doc{container:doc / inline-size}@container doc (max-width: 34em)${two}`).status, 'unknown');
});

test('without the defaultFontSize assumption, a query in rem stays Unknown', () => {
  assert.equal(run(`@media (max-width: 34rem)${two}`, '', {}).status, 'unknown');
  assert.equal(run(`.doc{container:doc / inline-size}@container doc (max-width: 34rem)${two}`, '', {}).status, 'unknown');
  // A px root font-size is enough for the container query.
  assert.equal(run(`.doc{container:doc / inline-size}@container doc (max-width: 34rem)${two}`, 'html{font-size:16px}', {}).status, 'verified');
});

// Found in review (#148): a root font size resolved in one region of the viewport range (10px from 700px) was kept in
// the regions where it does not resolve (2vw, larger below 700px).
test('a root font size that resolves only in part of the range leaves rem Unknown in the rest', () => {
  const cq = `.doc{container:doc / inline-size}@container doc (max-width: 40rem)${two}`;
  assert.equal(run(cq, 'html{font-size:2vw}@media (min-width:700px){html{font-size:10px}}').status, 'unknown');
  assert.equal(run(cq, 'html{font-size:larger}@media (min-width:700px){html{font-size:10px}}').status, 'unknown');
  // A rem length too.
  assert.equal(run('.a{width:5rem}', 'html{font-size:2vw}@media (min-width:700px){html{font-size:10px}}').status, 'unknown');
  // Resolved in every region: decided.
  assert.equal(run(cq, 'html{font-size:12px}@media (min-width:700px){html{font-size:10px}}').status, 'verified');
});
