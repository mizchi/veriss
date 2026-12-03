// clip-path and clip change only painting and hit testing, never the layout (CSS Masking 1 §3, CSS 2.2 §11.1.2): the
// box and its descendants keep their geometry. A partial clip is a localized Unknown for the rules that read what is
// painted or hit where the clip applies (a box it clips covering another, the visible area of a target inside it),
// and no reason at all for the layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const reset = `*{box-sizing:border-box;margin:0}html,body,.page{${g}}`;
const viewport = {min: 320, max: 800, height: {min: 480, max: 900}};
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown');
const codes = (r, code) => r.diagnostics.filter(d => d.code === code);

// A panel with a button and an absolute layer laid over it.
const panel = (layerCSS, options = {}) => analyzeHTML('<html lang="en"><body><main class="page"><div class="card"><button class="b" aria-label="Save"></button><div class="layer"><div class="t"></div></div></div></main></body></html>', {
  name: 'P', viewport, ...options,
  css: `${reset}.page{background:#fff;color:#000}.card{${g};position:relative;grid-auto-rows:40px}.b{appearance:none;display:block;padding:0;border:0;min-width:0;min-height:0;height:40px;background:#246}.layer{position:absolute;inset:0;background:#fff}.t{height:20px}${layerCSS}`,
});

const rect = (r, box) => { const s = r.sizes.find(s => s.box === box); return [s.rect.inlineStart, s.rect.blockStart, s.inlineSize, s.blockSize].map(x => JSON.stringify(x)).join(' '); };

test('a partial clip-path is no reason for the layout: the box and its descendants keep their geometry', () => {
  for (const clip of ['polygon(0 0, 0 100%, 30% 100%, 30% 0, 70% 0, 70% 100%, 100% 100%, 100% 0)', 'polygon(0 0, calc((100vw - 300px) / 2) 0, calc((100vw - 300px) / 2) 100%, 0 100%)', 'inset(10px 20%)', 'circle(40%)', 'ellipse(50% 40% at 50% 50%)', 'inset(0 round 8px)', 'url(#m)', 'border-box', 'circle(40%) padding-box', 'path("M0 0 L10 10 Z")']) {
    const plain = panel(''), clipped = panel(`.layer{clip-path:${clip}}`);
    assert.equal(clipped.status, 'verified', `${clip}: ${JSON.stringify(unknowns(clipped).map(d => d.message))}`);
    assert.equal(rect(clipped, '.layer'), rect(plain, '.layer'), clip);
    assert.equal(rect(clipped, '.t'), rect(plain, '.t'), clip);
  }
});

test('a clip-path the browser drops (not a shape, a box or url()) stays Unknown where it wins', () => {
  for (const clip of ['polygon(0 0', 'banana(1px)', 'circle(40%) circle(20%)'])
    assert.equal(panel(`.layer{clip-path:${clip}}`).status, 'unknown', clip);
});

test('a box a partial clip-path clips does not certainly cover what is under it: U_A11Y_CLIPPED, not E_A11Y_OCCLUDED', () => {
  const covered = panel('', {accessibility: true});
  assert.deepEqual(codes(covered, 'E_A11Y_OCCLUDED').map(d => d.box), ['.b']);
  const clipped = panel('.layer{clip-path:polygon(0 0, 0 100%, 10% 100%, 10% 0)}', {accessibility: true});
  assert.deepEqual(codes(clipped, 'E_A11Y_OCCLUDED'), []);
  // Each cover finding (occluded, focus obscured, the click trap of the layer) is Unknown instead, naming the clip.
  assert.deepEqual(codes(clipped, 'U_A11Y_CLIPPED').map(d => [d.was, d.box]).sort(), [['E_A11Y_CLICK_TRAP', '.layer'], ['E_A11Y_FOCUS_OBSCURED', '.b'], ['E_A11Y_OCCLUDED', '.b']]);
  const u = codes(clipped, 'U_A11Y_CLIPPED').find(d => d.rule === 'occluded-target');
  assert.match(u.message, /clip-path: polygon/);
  // Only there: the layout and every other rule are judged (no layout Unknown).
  assert.deepEqual(unknowns(clipped).map(d => d.code).filter(c => c !== 'U_A11Y_CLIPPED'), []);
  // A clip that clips the cover to nothing is the visually hidden pattern, as before.
  assert.deepEqual(codes(panel('.layer{clip-path:inset(50%)}', {accessibility: true}), 'U_A11Y_CLIPPED'), []);
});

test('a target inside a clipped box: its visible area is not known (target-size Unknown there only)', () => {
  const r = panel('.layer{pointer-events:none;background:none}.card{clip-path:inset(0 0 10px 0)}', {accessibility: true});
  assert.deepEqual(codes(r, 'U_A11Y_CLIPPED').map(d => [d.box, d.rule]), [['.b', 'target-size']]);
  // Unclipped, the same button passes.
  assert.equal(panel('.layer{pointer-events:none;background:none}', {accessibility: true}).status, 'verified');
});

test('clip: rect(auto, auto, auto, auto) is no clip; a rect of lengths clips the paint of an absolute box only', () => {
  for (const clip of ['rect(auto auto auto auto)', 'rect(auto, auto, auto, auto)', 'auto']) {
    const r = panel(`.layer{clip:${clip}}`, {accessibility: true});
    assert.deepEqual(codes(r, 'E_A11Y_OCCLUDED').map(d => d.box), ['.b'], clip);
    assert.deepEqual(unknowns(r), [], clip);
  }
  const r = panel('.layer{clip:rect(0, 20px, 40px, 0)}', {accessibility: true});
  assert.deepEqual(codes(r, 'E_A11Y_OCCLUDED'), []);
  assert.deepEqual(codes(r, 'U_A11Y_CLIPPED').filter(d => d.rule === 'occluded-target').map(d => d.box), ['.b']);
  assert.match(codes(r, 'U_A11Y_CLIPPED')[0].message, /clip: rect\(0, 20px, 40px, 0\)/);
  assert.equal(panel('.layer{clip:rect(0, 20px, 40px, 0)}').status, 'verified');
  // On a box that is not absolutely positioned clip does nothing (CSS 2.2 §11.1.2).
  const still = panel('.layer{clip:rect(0, 20px, 40px, 0)}.t{clip:rect(0 1px 1px 0)}', {accessibility: true});
  assert.deepEqual(codes(still, 'U_A11Y_CLIPPED').filter(d => d.rule === 'occluded-target').map(d => d.box), ['.b']);
  assert.ok(codes(still, 'U_A11Y_CLIPPED').every(d => !/clip: rect\(0, 1px/.test(d.message)));
});

test('clip-path makes a stacking context: a z-index inside it does not escape', () => {
  // .layer has no z-index; its child .t has z-index 5. Without clip-path .t paints above a later z-index 1 sibling.
  const html = '<html lang="en"><body><main class="page"><div class="card"><div class="layer"><a class="t" href="/x" aria-label="Go"></a></div><div class="top"></div></div></main></body></html>';
  const run = extra => analyzeHTML(html, {name: 'P', viewport, accessibility: true, css: `${reset}.page{background:#fff;color:#000}.card{position:relative;height:60px}.layer{position:absolute;inset:0}.t{position:relative;z-index:5;display:block;width:60px;height:30px;color:#000}.top{position:absolute;z-index:1;inset:0;background:#fff}${extra}`});
  assert.deepEqual(codes(run(''), 'E_A11Y_OCCLUDED'), []);
  // With clip-path on .layer (z-index auto) .layer is a stacking context at z 0: .top (z 1) paints over .t.
  const r = run('.layer{clip-path:inset(0 0 1px 0)}');
  assert.deepEqual(codes(r, 'E_A11Y_OCCLUDED').map(d => d.box), ['.t'], JSON.stringify(r.diagnostics.map(d => d.code)));
});

test('integrity: text that spills into its neighbour where a clip may cut it away is Unknown, not a collision', async () => {
  const {analyzeLayout} = await import('../src/index.mjs');
  const font = {family: 'Roboto', size: 16, lineHeight: 20, weight: 400};
  const line = width => ({minInlineSize: width, intrinsicBlockSize: 20, wrap: 'nowrap', font, textMetrics: {kind: 'content', text: 'x', width}});
  const tree = {tag: 'main', classes: ['row'], children: [{tag: 'p', classes: ['t', 'a'], text: true}, {tag: 'p', classes: ['t', 'b'], text: true}]};
  const css = extra => `* { box-sizing: border-box; margin: 0; }\n.t { white-space: nowrap; font-family: Roboto; font-size: 16px; line-height: 20px; }\n.row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }\n${extra}`;
  const run = extra => analyzeLayout(tree, {name: 'Page', css: css(extra), viewport: {min: 320, max: 1280, height: {min: 400, max: 900}}, integrity: true, boxes: {'.a': {...line(400), overflow: 'visible'}, '.b': line(100)}});
  assert.ok(run('').diagnostics.some(d => d.code === 'E_LAYOUT_TEXT_COLLISION'));
  const clipped = run('.a { clip-path: inset(0 50% 0 0); }');
  assert.deepEqual(clipped.diagnostics.filter(d => /TEXT_(?:COLLISION|CLIPPED)/.test(d.code)).map(d => [d.code, d.severity]), [['U_LAYOUT_TEXT_CLIPPED', 'unknown']]);
});

test('target-overlap with a clipped target is Unknown (its hit area may be cut where they meet)', () => {
  const html = '<html lang="en"><body><main class="page"><div class="card"><a class="x" href="/x" aria-label="X"></a><a class="y" href="/y" aria-label="Y"></a></div></main></body></html>';
  const run = extra => analyzeHTML(html, {name: 'P', viewport, accessibility: true, css: `${reset}.page{background:#fff;color:#000}.card{position:relative;height:60px}.x,.y{position:absolute;top:0;display:block;width:40px;height:40px}.x{left:0}.y{left:20px}${extra}`});
  assert.ok(codes(run(''), 'E_A11Y_TARGET_OVERLAP').length);
  const r = run('.y{clip-path:inset(0 0 0 20px)}');
  assert.deepEqual(codes(r, 'E_A11Y_TARGET_OVERLAP'), []);
  assert.ok(codes(r, 'U_A11Y_CLIPPED').some(d => d.was === 'E_A11Y_TARGET_OVERLAP'));
});
