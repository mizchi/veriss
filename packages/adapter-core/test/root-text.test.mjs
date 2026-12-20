import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeStates} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';

// Text at the state's root is the body's own text (the page wrapper puts the state in <body>): it gets the text
// contract as an element's text does (issue #203).
const pageCSS = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const run = (html, opts = {}, css = '') => analyzeStates({states: [{html, choices: {}}], css}, {pageCSS, viewport, assumeText: true, ...opts});

test('text at the root gets the assumed text contract, as the same text in an element does', () => {
  assert.equal(run('<p>Hello</p>').status, 'verified');
  const root = run('Hello');
  assert.equal(root.status, 'verified', JSON.stringify(root.states[0].report.diagnostics.filter(d => d.severity === 'unknown')));
});

test('phrasing children of the root fold into its text, as they do in an element', () => {
  assert.equal(run('<p>Posted <strong>today</strong></p>').status, 'verified');
  assert.equal(run('Posted <strong>today</strong>').status, 'verified');
});

test('a page wrapper that does not take the root class leaves root text Unknown', () => {
  assert.equal(run('Hello', {page: html => `<html lang="en"><body>${html}</body></html>`}).status, 'unknown');
});

test('a root with elements only gets no marker of its own', () => {
  const result = run('<div><p>Hello</p></div>');
  assert.equal(result.status, 'verified');
  assert.ok(!/__text/.test(result.states[0].report.diagnostics.map(d => d.box).join()));
});

test('root text measured with the font file is checked against the body\'s width', async () => {
  const fonts = {Roboto: {file: fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}};
  const textMetrics = await loadTextMetrics({fonts});
  const css = 'body{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#000;white-space:nowrap;width:40px}';
  const fits = 'body{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#000;white-space:nowrap;width:300px}';
  const inP = run('<p>Account name</p>', {textMetrics, fonts}, css), atRoot = run('Account name', {textMetrics, fonts}, css);
  assert.equal(inP.status, 'violated', 'control: the same text in a p overflows the 40px body');
  assert.equal(atRoot.status, 'violated', JSON.stringify(atRoot.states[0].report.diagnostics.filter(d => d.severity !== 'info').map(d => d.code)));
  assert.equal(run('Account name', {textMetrics, fonts}, fits).status, 'verified');
});

// Review of #204 (CodeRabbit).

test('the page CSS is checked too before text runs are wrapped in spans (it could match the span)', () => {
  const opts = {pageCSS: `${pageCSS}body>span{width:1000px}`};
  const wide = analyzeStates({states: [{html: 'Hello <div class="d"></div>', choices: {}}], css: '.d{height:10px}'}, {viewport, assumeText: true, ...opts});
  assert.ok(!wide.findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(wide.findings.map(f => `${f.code} ${f.box}`)));
});

test('noshift finds its element in the markup as analysed (after text runs are wrapped)', () => {
  const css = 'html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start;margin:0}.d{height:10px}';
  const plain = [{html: 'Hello <div class="d" data-veriss="noshift: d"></div>', choices: {moved: false}}, {html: 'Hello <div class="d" data-veriss="noshift: d" style="margin-top:20px"></div>', choices: {moved: true}}];
  const result = analyzeStates({states: plain, css}, {viewport, assumeText: true});
  assert.ok(result.findings.some(f => f.code === 'E_LAYOUT_NOSHIFT'), JSON.stringify({status: result.status, findings: result.findings.map(f => f.code), unknowns: result.unknowns}));
});

test('measured root text under white-space: pre keeps its line breaks (two lines are not one)', async () => {
  const fonts = {Roboto: {file: fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}};
  const textMetrics = await loadTextMetrics({fonts});
  const css = 'body{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#000;white-space:pre;width:300px;height:24px;overflow:visible}';
  const inP = run('<p>Hello\nWorld</p>', {textMetrics, fonts}, css.replace('body{', 'p{'));
  assert.notEqual(inP.status, 'verified', 'control: the same text in a p is not verified');
  const atRoot = run('Hello\nWorld', {textMetrics, fonts}, css);
  assert.notEqual(atRoot.status, 'verified', JSON.stringify(atRoot.states[0].report.diagnostics.filter(d => d.severity !== 'info').map(d => d.code)));
});

test('the usual universal reset in the page CSS (margin: 0, box-sizing) does not stop the wrapping; any other universal rule does', () => {
  const src = '<div class="tag">design<button class="x" type="button" aria-label="Remove"></button></div>';
  const css = '.tag{display:flex;column-gap:4px}.x{display:block;width:16px;height:16px;padding:0;border:0}';
  const structure = page => analyzeStates({states: [{html: src, choices: {}}], css}, {viewport, assumeText: true, pageCSS: page}).states.some(s => s.report.diagnostics.some(d => d.code === 'U_LAYOUT_STRUCTURE'));
  assert.equal(structure(`*{box-sizing:border-box;margin:0}${pageCSS}`), false);
  assert.equal(structure(`*,::before,::after{box-sizing:border-box}*{margin:0;padding:0}${pageCSS}`), false);
  assert.equal(structure(`*{margin:0;line-height:2}${pageCSS}`), true);
  assert.equal(structure(`*{margin:0;font-weight:700}${pageCSS}`), true);
  assert.equal(structure(`${pageCSS}.tag > *{margin:0}`), true, 'a universal selector inside a rule is not the reset');
});
