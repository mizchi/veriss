// letter-spacing in em (and rem) computes to an absolute length at the element that declares it (CSS Text 3 §8.2: the
// computed value is an absolute length) and inherits as that length, whatever the descendants' font sizes. Measured in
// Chromium 156, Firefox 157 and WebKit 27.2: body { font-size: 16px; letter-spacing: .02em } gives 0.32px on a 12px
// and a 24px child (getComputedStyle, and the text widths grow by 0.32px per character). A leading-dot number (.02em,
// -.01em) is the same value. A percentage inherits as a percentage (re-resolved per element) and stays Unsupported.
// Here the computed value is read back through the text-font check: a contract measured with the same spacing is
// verified, any other names the computed spacing.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeLayout} from '../src/index.mjs';
import {analyzeHTML} from '../src/html.mjs';

const tree = () => ({tag: 'main', classes: ['row'], children: [{tag: 'p', classes: ['name'], text: true}]});
const css = extra => `* { box-sizing: border-box; margin: 0; }
.row { display: grid; grid-template-columns: minmax(0, 1fr); padding: 0 8px; font-size: 16px; }
.name { white-space: nowrap; font-family: "Noto Sans JP"; font-size: 16px; line-height: 24px; }
${extra}`;
const bounds = Array.from({length: 11}, (_, n) => n === 0 ? 0 : 16 * n + 0.015625);
const domain = {kind: 'domain', characters: 'あいう', maxLength: 10, perCharacter: 16, pairAdjustment: 0, bounds, widest: 'あ'};
const run = (extra, letterSpacing, ancestors = [{tag: 'html'}]) => {
  const font = {family: 'Noto Sans JP', size: 16, lineHeight: 24, weight: 400, ...(letterSpacing ? {letterSpacing} : {})};
  return analyzeLayout(tree(), {name: 'Card', css: css(extra), viewport: {min: 300, max: 400}, ancestors,
    boxes: {'.name': {minInlineSize: bounds[10], intrinsicBlockSize: 24, wrap: 'nowrap', font, textMetrics: domain}}});
};
const messages = report => report.diagnostics.map(d => `${d.code} ${d.message}`).join('\n');
// The computed letter-spacing of .name, read from the "differs from the measured 0px" reason (null: verified at 0).
const computed = extra => {
  const report = run(extra, 0);
  if (report.status === 'verified') return null;
  const m = /letter-spacing (\S+) differs from the measured 0px/.exec(messages(report));
  return m ? m[1] : messages(report);
};

test('em computes to px at the declaring element and inherits as px', () => {
  assert.equal(computed('.row { letter-spacing: 0.02em; }'), '0.32px');
  // The declaring element's font size, not the inheriting one's.
  assert.equal(computed('.row { font-size: 20px; letter-spacing: 0.02em; }'), '0.4px');
  assert.equal(computed('.name { letter-spacing: 0.1em; }'), '1.6px');
  assert.equal(run('.row { font-size: 20px; letter-spacing: 0.02em; }', 0.4).status, 'verified');
});

test('a leading-dot number is the same length (.02em, -.01em, .5px)', () => {
  assert.equal(computed('.row { letter-spacing: .02em; }'), '0.32px');
  assert.equal(computed('.row { font-size: 15px; letter-spacing: -.01em; }'), '-0.15px');
  assert.equal(computed('.name { letter-spacing: .5px; }'), '0.5px');
  assert.equal(computed('.name { letter-spacing: -.5px; }'), '-0.5px');
  assert.equal(run('.row { letter-spacing: .02em; }', 0.32).status, 'verified');
});

test('the product is exact (no nearest double): 13.33px × .07em is 0.9331px', () => {
  assert.equal(computed('.row { font-size: 13.33px; letter-spacing: .07em; }'), '0.9331px');
});

test('rem resolves against the root font size, as does a rem font-size before em spacing', () => {
  // The root's font size is known only where html is laid out (analyzeHTML).
  const page = (extra, letterSpacing) => analyzeHTML('<html lang="en"><body><main class="row"><p class="name">x</p></main></body></html>', {name: 'P', css: css(extra), viewport: {min: 300, max: 400},
    boxes: {'.name': {minInlineSize: bounds[10], intrinsicBlockSize: 24, wrap: 'nowrap', font: {family: 'Noto Sans JP', size: 16, lineHeight: 24, weight: 400, ...(letterSpacing ? {letterSpacing} : {})}, textMetrics: domain}}});
  const spacing = extra => /letter-spacing (\S+) differs from the measured 0px/.exec(messages(page(extra, 0)))?.[1] ?? messages(page(extra, 0));
  assert.equal(spacing('html { font-size: 16px; } .row { letter-spacing: .5rem; }'), '8px');
  assert.equal(spacing('html { font-size: 16px; } .row { font-size: 1.25rem; letter-spacing: .1em; }'), '2px');
  assert.equal(page('html { font-size: 16px; } .row { font-size: 1.25rem; letter-spacing: .1em; }', 2).status, 'verified');
  // A root font size that is not resolved leaves rem spacing unresolved.
  assert.match(spacing('html { font-size: larger; } .row { letter-spacing: .5rem; }'), /U_LAYOUT/);
});

test('normal and 0 are no spacing; a percentage stays Unknown', () => {
  assert.equal(computed('.row { letter-spacing: normal; }'), null);
  assert.equal(computed('.row { letter-spacing: 0; }'), null);
  const report = run('.row { letter-spacing: 10%; }', 0);
  assert.equal(report.status, 'unknown');
  assert.match(messages(report), /Unsupported letter-spacing: 10%/);
});

test('em on an element whose font-size is not a known px length stays Unknown', () => {
  const report = run('.row { font-size: larger; letter-spacing: .02em; }', 0);
  assert.equal(report.status, 'unknown');
});
