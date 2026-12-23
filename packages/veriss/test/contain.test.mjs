// contain: layout and contain: paint (CSS Containment 2 §3.2, §3.3) map onto features the model has: both make the
// box the containing block of its absolute and fixed descendants (as a transform does), a stacking context and an
// independent formatting context (its children's margins do not collapse through it); paint also clips the contents
// to the padding box, as overflow: clip does. size, inline-size and strict (size) stay Unknown.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const viewport = {min: 400, max: 400, height: {min: 600, max: 600}};
const scrollbars = [{name: 'overlay', inlineSize: 0, blockSize: 0}];
const run = (css, html, options = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', viewport, scrollbars, css: `*{box-sizing:border-box;margin:0}html,body,.page{${g}}${css}`, ...options});
const unknown = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code} ${d.message}`);
const n = t => { const [a, b = '1'] = String(t ?? '0').split('/'); return Number(a) / Number(b); };
const at = (r, box) => { const s = r.sizes.find(s => s.box === box); const v = x => n(x.constant) + 400 * n(x.coefficient) + 600 * n(x.heightCoefficient); return [v(s.rect.inlineStart), v(s.rect.blockStart), v(s.inlineSize), v(s.blockSize)]; };

const nested = '<main class="page"><div class="top"></div><div class="a"><div class="o"></div></div></main>';
const nestedCSS = extra => `.top{height:50px}.a{height:100px;margin-left:30px}.o{position:absolute;top:10px;left:10px;width:20px;height:20px}${extra}`;

test('contain: layout / paint / content make the containing block of an absolute descendant (as position: relative)', () => {
  // .o spans its containing block less 10px a side: 350px wide in .a (370px), 380px in the initial containing block.
  const size = r => { const s = r.sizes.find(s => s.box === '.o'); return n(s.inlineSize.constant) + 400 * n(s.inlineSize.coefficient); };
  const css = extra => nestedCSS(`.o{right:10px;width:auto}${extra}`);
  assert.equal(size(run(css(''), nested)), 380);
  const relative = run(css('.a{position:relative}'), nested);
  assert.deepEqual(at(relative, '.o'), [40, 60, 350, 20]);
  for (const contain of ['layout', 'layout style']) {
    const r = run(css(`.a{contain:${contain}}`), nested);
    assert.deepEqual(unknown(r), [], contain);
    assert.deepEqual(at(r, '.o'), [40, 60, 350, 20], contain);
  }
  // paint clips as overflow: clip does: inside it the descendants keep their size but have no position here.
  for (const contain of ['paint', 'content', 'style paint', 'paint layout']) {
    const r = run(css(`.a{contain:${contain}}`), nested);
    assert.deepEqual(unknown(r), [], contain);
    assert.equal(size(r), 350, contain);
  }
});

test('contain: layout / paint trap a fixed descendant (placed against the box, not the viewport): W_LAYOUT_FIXED_TRAPPED naming it', () => {
  for (const contain of ['layout', 'paint', 'content']) {
    const r = run(nestedCSS(`.a{contain:${contain}}.o{position:fixed}`), nested);
    assert.equal(r.status, 'unknown', contain);
    const w = (r.layoutWarnings ?? []).find(w => w.code === 'W_LAYOUT_FIXED_TRAPPED');
    assert.match(w?.message ?? '', new RegExp(`contain: ${contain === 'content' ? 'layout paint' : contain}`), contain);
  }
  // contain: style alone does not.
  assert.equal((run(nestedCSS('.a{contain:style}.o{position:fixed}'), nested).layoutWarnings ?? []).filter(w => w.code === 'W_LAYOUT_FIXED_TRAPPED').length, 0);
});

test('contain: layout / paint make an independent formatting context: a child margin stays inside', () => {
  const html = '<main class="page"><div class="a"><div class="c"></div></div></main>';
  const css = extra => `.page{display:block}.a{display:block}.c{display:block;height:20px;margin-top:16px}${extra}`;
  // Without it the child's top margin collapses through .a: .a starts at 16 and is 20px tall.
  assert.deepEqual(at(run(css(''), html), '.a'), [0, 16, 400, 20]);
  for (const contain of ['layout', 'paint']) {
    const r = run(css(`.a{contain:${contain}}`), html);
    assert.deepEqual(unknown(r), [], contain);
    assert.deepEqual(at(r, '.a'), [0, 0, 400, 36], contain);
    if (contain === 'layout') assert.deepEqual(at(r, '.c'), [0, 16, 400, 20]);
  }
});

test('contain: paint clips the contents to the padding box (as overflow: clip); layout does not', () => {
  const html = '<main class="page"><div class="a"><div class="c"></div></div></main>';
  const css = extra => `.a{height:40px}.c{height:100px}${extra}`;
  const clip = run(css('.a{overflow:clip}'), html, {boxes: {'.a': {overflowBlock: 'clip'}}});
  const paint = run(css('.a{contain:paint}'), html, {boxes: {'.a': {overflowBlock: 'clip'}}});
  assert.equal(paint.status, clip.status);
  assert.deepEqual(unknown(paint), []);
  // As with overflow: clip, the clipped content is reported where the box is checked with the integrity rules.
  const integrity = css => run(css, html, {integrity: true}).diagnostics.map(d => d.code).sort();
  assert.deepEqual(integrity(css('.a{contain:paint}')), integrity(css('.a{overflow:clip}')));
});

test('contain makes a stacking context: a z-index inside it does not escape', () => {
  const html = '<main class="page"><div class="card"><div class="layer"><a class="t" href="/x" aria-label="Go"></a></div><div class="top"></div></div></main>';
  const css = extra => `.page{background:#fff;color:#000}.card{position:relative;height:60px}.layer{position:absolute;inset:0}.t{position:relative;z-index:5;display:block;width:60px;height:30px}.top{position:absolute;z-index:1;inset:0;background:#fff}${extra}`;
  assert.deepEqual(run(css(''), html, {accessibility: true}).diagnostics.filter(d => d.code === 'E_A11Y_OCCLUDED'), []);
  for (const contain of ['layout', 'paint']) {
    const r = run(css(`.layer{contain:${contain}}`), html, {accessibility: true});
    assert.deepEqual(r.diagnostics.filter(d => d.code === 'E_A11Y_OCCLUDED').map(d => d.box), ['.t'], contain);
  }
});

test('contain: size, inline-size and strict stay Unknown; so do layout and paint on html and body', () => {
  for (const contain of ['size', 'inline-size', 'strict', 'size layout'])
    assert.equal(run(nestedCSS(`.a{contain:${contain}}`), nested).status, 'unknown', contain);
  for (const sel of ['html', 'body'])
    assert.equal(run(nestedCSS(`${sel}{contain:paint}`), nested).status, 'unknown', sel);
  // A losing contain: layout is still no reason (PR #99), and a winning contain: none undoes it.
  assert.deepEqual(unknown(run(nestedCSS('.a{contain:size}.a{contain:none}'), nested)), []);
});
