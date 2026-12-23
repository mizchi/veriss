// #166: a block whose children are all inline phrasing elements is one text leaf (its own text contract sizes the line),
// also when an element nests another (a repository name: <a>owner</a> <span>/</span> <a><strong>repo</strong></a>).
// Each element stays inline and in flow; one that is a block, positioned or floated keeps the line Unknown.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';
import { fileURLToPath } from 'node:url';

const metrics = await loadTextMetrics({fonts: {Roboto: {file: fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}}});
const font = {family: 'Roboto', size: 20, lineHeight: 30, weight: 400};
const css = extra => `*{box-sizing:border-box;margin:0;padding:0}html,body,.page{display:grid;grid-template-columns:minmax(0,1fr)}.p{font-family:Roboto;font-size:20px;line-height:30px;font-weight:400;white-space:nowrap}${extra}`;
const analyze = (html, inline, extra = '') => {
  const boxes = metrics.resolveBoxes({'.p': {text: {content: 'mizchi / vrt', font, inline}, wrap: 'nowrap'}});
  return analyzeHTML(`<html lang="en"><body><div class="page"><p class="p">${html}</p><div class="n"></div></div></body></html>`,
    {name: 'P', css: css(extra), viewport: {min: 320, max: 800, height: {min: 300, max: 300}}, boxes});
};
const value = t => { const [n, d = '1'] = String(t).split('/'); return Number(n) / Number(d); };
const at = (a, W) => value(a.coefficient) * W + value(a.constant);

test('a line of links with a nested span is one text leaf with bounds for each piece', () => {
  const r = analyze('<a class="o" href="#">mizchi</a> <span class="s">/</span> <a class="r" href="#"><span class="i">vrt</span></a>',
    {'.o': 'mizchi', '.s': '/', '.r': 'vrt'});
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown')));
  const of = sel => r.inlineBounds.find(row => row.box.startsWith(sel));
  for (const W of [320, 800]) {
    assert.ok(at(of('.s').outer.inlineStart, W) > at(of('.o').outer.inlineStart, W) + at(of('.o').inner.inlineSize, W) - 1e-6);
    assert.ok(at(of('.r').outer.inlineStart, W) > at(of('.s').outer.inlineStart, W));
    assert.equal(at(of('.r').outer.blockStart, W), at(of('.o').outer.blockStart, W));
  }
});

test('a nested strong measured in its weight is folded; unmeasured, it is Unknown', () => {
  const html = '<a class="o" href="#">mizchi</a> <span class="s">/</span> <a class="r" href="#"><strong class="b">vrt</strong></a>';
  // (A declared weight: the UA's font-weight: bolder of strong is not resolved to a number, so it stays Unknown.)
  const measured = analyze(html, {'.o': 'mizchi', '.s': '/', '.b': {text: 'vrt', weight: 700}}, '.b{font-weight:700}');
  assert.equal(measured.status, 'verified', JSON.stringify(measured.diagnostics.filter(d => d.severity === 'unknown')));
  const unmeasured = analyze(html, {'.o': 'mizchi', '.s': '/', '.r': 'vrt'}, '.b{font-weight:700}');
  assert.equal(unmeasured.status, 'unknown');
  assert.match(unmeasured.diagnostics.find(d => d.severity === 'unknown').message, /changes the font inside text measured as one run/);
});

test('a nested element that is not inline keeps the line Unknown', () => {
  for (const extra of ['.i{display:block}', '.i{position:absolute}', '.i{float:left}', '.i{display:inline-block}', '@media (min-width:600px){.r{font-style:normal}.i{display:block}}']) {
    const r = analyze('<a class="o" href="#">mizchi</a> <span class="s">/</span> <a class="r" href="#"><span class="i">vrt</span></a>',
      {'.o': 'mizchi', '.s': '/', '.r': 'vrt'}, extra);
    assert.equal(r.status, 'unknown', extra);
  }
});

test('one link with no contract of its own, nesting others, is sized by the paragraph', () => {
  const boxes = text => metrics.resolveBoxes({'.p': {text: {content: 'Read the guide', font, inline: {'.a': text}}, wrap: 'nowrap'}});
  const run = (html, extra = '') => analyzeHTML(`<html lang="en"><body><div class="page"><p class="p">${html}</p></div></body></html>`,
    {name: 'P', css: css(extra), viewport: {min: 320, max: 800, height: {min: 300, max: 300}}, boxes: boxes(extra ? {text: 'Read the guide', weight: 700} : 'Read the guide')});
  for (const [html, extra] of [['<a class="a" href="#">Read the <span>guide</span></a>', ''], ['<a class="a" href="#"><strong>Read the guide</strong></a>', '.a,.a strong{font-weight:700}']]) {
    const r = run(html, extra);
    assert.equal(r.status, 'verified', `${html}: ${JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown'))}`);
    assert.ok(r.inlineBounds.some(row => row.box.startsWith('.a')));
  }
});

// A details is not folded into a text: what it renders depends on its open state and its summary, which the folded
// text would skip (an open state decided at run time, or a details without a summary, stays Unknown).
test('a details of inline elements is not folded past its open state', async () => {
  const {htmlBoxTree} = await import('../src/html.mjs');
  const {analyzeLayout} = await import('../src/index.mjs');
  const options = metrics.resolveOptions({name: 'P', css: css('.d{display:block}'), viewport: {min: 320, max: 800, height: {min: 300, max: 300}}, boxes: {'.p': {text: {content: 'guide', font}, wrap: 'nowrap'}}});
  const page = '<html lang="en"><body><div class="page"><details class="p d"><a class="a" href="#"><span class="s">guide</span></a></details><div class="n"></div></div></body></html>';
  const dynamic = htmlBoxTree(page).tree, mark = b => { if (b.tag === 'details') b.detailsOpen = 'dynamic'; (b.children ?? []).forEach(mark); };
  mark(dynamic);
  assert.equal(analyzeLayout(dynamic, options).status, 'unknown');
  assert.equal(analyzeLayout(htmlBoxTree(page.replace('<details class="p d">', '<details class="p d" open>')).tree, options).status, 'unknown');
});

// Each nested element is checked in the region its parent's style holds in, so a breakpoint that splits every level
// does not multiply the work (with the whole region each time, 20 levels made about a million style calls).
test('deeply nested inline elements under a breakpoint are folded within the work limit', () => {
  const html = '<a class="o" href="#">' + '<span class="x">'.repeat(20) + 'mizchi' + '</span>'.repeat(20) + '</a>';
  const r = analyze(html, {'.o': 'mizchi'}, '.x{color:red}@media (min-width:600px){.x{color:blue}}');
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));
});
