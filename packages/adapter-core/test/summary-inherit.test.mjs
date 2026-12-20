// ADR-0031: inherited values with text measured from a font file (Roboto). A child's text inherits its font-size from
// where the parent puts it, and children passed into a slot inherit from the slot's ancestors in the child.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeStates, boundary} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';
import {inferSummary} from 'veriss/component-summary';

const fonts = {Roboto: {file: fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}};
let textMetrics;
test.before(async () => { textMetrics = await loadTextMetrics({fonts}); });
const options = () => ({pageCSS: '*{box-sizing:border-box;margin:0}', assumeText: true, textMetrics, fonts, defaultFontSize: 16});
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];
// A row: the text (nowrap, measured) and a 100px box side by side.
const rowCSS = '.row{display:flex;font-family:Roboto;line-height:24px}.t{white-space:nowrap;flex:none}.b{display:block;flex:none;width:100px}';
const rowHTML = '<div class="row"><p class="t">Hello world</p><i class="b"></i></div>';

test('a parent\'s font-size does not pass through a summary made at another font-size', () => {
  const row = inferSummary(analyzeStates({states: [{html: rowHTML, choices: {}}], css: rowCSS}, {...options(), viewport: {min: 0, max: 800}, host: {min: 0, max: 800}}), {component: 'Row'});
  assert.ok(row.host.verified.length, JSON.stringify(row.host));
  const parent = css => analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Row', undefined, [], [], 3)}</main>`, choices: {}}], css}, {...options(), viewport: {min: 250, max: 800}, summaries: {Row: row}});
  assert.equal(parent('').status, 'verified', codes(parent('')).join());
  // At 40px the text alone is wider than 250px - 100px: drawn, the row overflows at 250px.
  const expanded = analyzeStates({states: [{html: `<main class="p">${rowHTML}</main>`, choices: {}}], css: `.p{font-size:40px}${rowCSS}`}, {...options(), viewport: {min: 250, max: 800}});
  assert.equal(expanded.status, 'violated', codes(expanded).join());
  const r = parent('.p{font-size:40px}');
  assert.notEqual(r.status, 'verified');
  assert.ok(codes(r).includes('U_LAYOUT_CHILD_SIZE'), codes(r).join());
});

test('children passed into a slot are analysed at the font-size the slot\'s ancestors give', () => {
  const frame = size => inferSummary(analyzeStates({states: [{html: `<section class="frame"><div class="body">${boundary('slot', 'children', undefined, [], [], 4)}</div></section>`, choices: {}}], css: `.body{font-size:${size}}`},
    {...options(), viewport: {min: 0, max: 800}, host: {min: 0, max: 800}}), {component: 'Frame'});
  const page = size => analyzeStates({states: [{html: `<main class="p">${boundary('component', 'Frame', undefined, [], [], 3)}<!--isle-children:0-->${rowHTML}<!--/isle-children:0--></main>`, choices: {}}], css: rowCSS},
    {...options(), viewport: {min: 250, max: 800}, summaries: {Frame: frame(size)}});
  // At 16px the row fits from 250px; at 40px (inherited from .body in Frame) it does not.
  assert.equal(page('16px').status, 'verified', codes(page('16px')).join());
  const big = page('40px');
  assert.equal(big.status, 'violated', codes(big).join());
  assert.ok(big.findings.some(f => f.severity === 'error' && f.via?.[0]?.slot), JSON.stringify(big.findings.map(f => f.code)));
});
