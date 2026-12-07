import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeStates} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';

// The constraints an author writes on an element have one grammar, written in either of two places, like style:
// a data-veriss attribute (a declaration list) or an @veriss rule in the stylesheet (a selector and the same
// declarations). Both mean what the older data-text-* attributes mean.
const file = fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const fonts = {Roboto: {file}};
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}span{display:block}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const letters = 'abcdefghijklmnopqrstuvwxyz';
const fontCSS = '.c{display:grid;grid-template-columns:120px}.name{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#000}';
const card = (textMetrics, {attrs = '', css = ''} = {}) => analyzeStates({states: [{html: `<div class="c"><span class="name" ${attrs}>Hello …</span></div>`, choices: {}}], css: fontCSS + css}, {pageCSS, viewport, assumeText: true, textMetrics, fonts});
const codes = r => [...new Set(r.findings.map(f => f.code))];
const measured = r => r.coverage.assumptions.some(a => /measured with the given font files/.test(a));

const spellings = n => ({
  'data-text-*': {attrs: `data-text-max-length="${n}" data-text-chars="${letters}" data-text-one-line`},
  'data-veriss': {attrs: `data-veriss="max-length: ${n}; chars: '${letters}'; lines: 1"`},
  '@veriss': {css: `@veriss .name { max-length: ${n}; chars: "${letters}"; lines: 1 }`},
});

test('data-veriss and @veriss mean what data-text-* means: a length bound measured on one line', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  for (const [name, spelling] of Object.entries(spellings(8))) assert.equal(card(textMetrics, spelling).status, 'verified', name);
  for (const [name, spelling] of Object.entries(spellings(30))) assert.ok(codes(card(textMetrics, spelling)).includes('E_LAYOUT_CONTENT'), name);
  // A length without lines: 1 wraps where the CSS lets it: no known line breaks, left to the assumption.
  for (const spelling of [{attrs: 'data-veriss="max-length: 8"'}, {css: '@veriss .name { max-length: 8 }'}]) {
    const r = card(textMetrics, spelling);
    assert.ok(!measured(r) && r.coverage.assumptions.some(a => /sized by assumption/.test(a)), JSON.stringify(spelling));
  }
});

test('a constraint that does not parse is an error, never dropped', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  for (const spelling of [
    {attrs: 'data-veriss="max-lenght: 8"'}, // unknown name
    {attrs: 'data-veriss="max-length: eight"'}, // not an integer
    {attrs: 'data-veriss="max-length: 0"'}, // out of range
    {attrs: 'data-veriss="chars: abc"'}, // chars is a string
    {css: '@veriss .name { lines: one }'},
    {css: '@media (min-width: 600px) { @veriss .name { max-length: 8 } }'}, // a constraint holds at every width
    {css: '@veriss .name:hover { max-length: 8 }'}, // and in every state
  ]) {
    const r = card(textMetrics, spelling);
    assert.ok(codes(r).includes('E_CONTRACT_SYNTAX'), `${JSON.stringify(spelling)}: ${codes(r)}`);
    assert.notEqual(r.status, 'verified');
  }
});

test('two places that give one element different values are an error; the same value twice is not', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  const conflict = card(textMetrics, {attrs: `data-veriss="max-length: 8; chars: '${letters}'; lines: 1"`, css: '@veriss .name { max-length: 30 }'});
  assert.ok(codes(conflict).includes('E_CONTRACT_CONFLICT'), codes(conflict).join());
  assert.equal(card(textMetrics, {attrs: `data-veriss="max-length: 8; chars: '${letters}'; lines: 1"`, css: '@veriss .name { max-length: 8 }'}).status, 'verified');
  assert.ok(codes(card(textMetrics, {attrs: `data-text-max-length="8" data-veriss="max-length: 9"`})).includes('E_CONTRACT_CONFLICT'));
});

test('lines above 1 is not modeled yet: Unknown, not a pass', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  const r = card(textMetrics, {attrs: `data-veriss="max-length: 8; chars: '${letters}'; lines: 2"`});
  assert.equal(r.status, 'unknown');
});

test('an @veriss rule that selects no element of any state is a warning', async () => {
  const textMetrics = await loadTextMetrics({fonts});
  assert.ok(codes(card(textMetrics, {css: '@veriss .title { max-length: 8 }'})).includes('W_CONTRACT_UNMATCHED'));
});
