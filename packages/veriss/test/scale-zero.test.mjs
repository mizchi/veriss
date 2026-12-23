// transform: scale(0) (a ripple or a tooltip before its animation, #60): the box keeps its place in the layout, but
// paints nothing and takes no clicks. Its painted rectangle is the centre point (the map about the centre with a zero
// factor), so it covers nothing; the e2e (layout-individual-transforms.spec.mjs) checks the hit test in each browser.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const run = (extra, html = '<main><button class="b">Go</button><div class="o"></div></main>') => analyzeHTML(html, {name: 'S',
  css: 'main{display:block;position:relative;width:300px;height:100px}.b{display:block;width:80px;height:40px;background:#fff;color:#000;border:0;font:16px/20px Arial}'
    + `.o{position:absolute;left:0;top:0;width:200px;height:80px;background:#000}${extra}`,
  boxes: {'.b': {minInlineSize: 20, maxInlineSize: 20, intrinsicBlockSize: 20}}, accessibility: true, viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});
const codes = r => [...new Set(r.diagnostics.filter(d => d.severity !== 'info').map(d => `${d.code} ${d.box}`))].sort();

test('a cover at scale(0) (in any spelling) covers nothing', () => {
  assert.ok(codes(run('')).includes('E_A11Y_OCCLUDED .b'));
  for (const css of ['.o{transform:scale(0)}', '.o{transform:scale(0, 0)}', '.o{transform:scaleX(0)}', '.o{transform:scaleY(0)}', '.o{transform:scale(0, 1)}', '.o{scale:0}', '.o{transform:translate(10px, 5px) scale(0)}', '.o{transform:scale3d(0, 0, 1)}']) {
    const r = run(css);
    assert.deepEqual(codes(r), [], css);
    assert.equal(r.status, 'verified', css);
  }
});

test('a control at scale(0) can be focused but shows no focus area', () => {
  assert.deepEqual(codes(run('.b{transform:scale(0)}.o{display:none}')), ['E_A11Y_FOCUS_AREA .b']);
});

test('a negative scale stays Unknown', () => {
  assert.equal(run('.o{transform:scale(-1)}').status, 'unknown');
});

test('without the accessibility or integrity checks a transform is still Unknown', () => {
  const r = analyzeHTML('<main><div class="o"></div></main>', {name: 'S', css: 'main{display:block;width:300px;height:100px}.o{width:20px;height:20px;transform:scale(0)}', viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});
  assert.equal(r.status, 'unknown');
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_CSS' && /moves the painted box/.test(d.message)));
});
