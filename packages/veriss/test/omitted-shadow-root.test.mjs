// A shadow root's content is not in serialized HTML (outerHTML drops it), so a page-covering layer inside one passed every
// occlusion and trap check (#48). A serializer that leaves a shadow root out marks its host with
// data-veriss-omitted="shadow-root"; the host is then Unknown where the layout reaches it, as the HTML alone cannot tell.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const run = host => analyzeHTML(`<main><a href="/a">Article</a>${host}</main>`, {name: 'shadow',
  css: 'main{display:block;color:#000;background:#fff}a{display:block;width:120px;height:20px;color:#00e;white-space:nowrap}'
    + '.ad{position:fixed;inset:0;z-index:3}.gone{display:none}',
  boxes: {a: {minInlineSize: 50, maxInlineSize: 50, intrinsicBlockSize: 20, wrap: 'nowrap'}},
  accessibility: true, viewport: {min: 400, max: 400, height: {min: 300, max: 300}}});

test('a host marked as having an omitted shadow root is Unknown', () => {
  const r = run('<div class="ad" data-veriss-omitted="shadow-root"></div>');
  assert.equal(r.status, 'unknown');
  const u = r.diagnostics.find(d => d.code === 'U_LAYOUT_HTML');
  assert.match(u?.message ?? '', /shadow root/);
});

test('the same empty host without the marker is checked as written', () => {
  // Seen as an empty layer over the link: the click goes to it.
  const r = run('<div class="ad"></div>');
  assert.equal(r.status, 'violated');
  assert.ok(r.diagnostics.some(d => d.code === 'E_A11Y_INVISIBLE_BLOCKER'));
});

test('a marked host inside a subtree that is not rendered does not make the page Unknown', () => {
  // (Like any input the layout cannot model, the host itself is Unknown once its styles are computed, display: none or not.)
  assert.equal(run('<div class="gone"><div data-veriss-omitted="shadow-root"></div></div>').status, 'verified');
});

test('an unrecognised omitted value is Unknown too, not silently ignored', () => {
  const r = run('<div class="ad" data-veriss-omitted="something-new"></div>');
  assert.equal(r.status, 'unknown');
  assert.match(r.diagnostics.find(d => d.code === 'U_LAYOUT_HTML')?.message ?? '', /something-new/);
});
