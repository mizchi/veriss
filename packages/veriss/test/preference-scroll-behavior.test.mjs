import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A prefers-reduced-motion rule that turns smooth scrolling on or off changes how a jump to an #id animates, never the
// layout: it does not make the page Unknown, and it is the reduced-motion rule W_A11Y_SMOOTH_SCROLL asks for.
const run = css => analyzeHTML('<html lang="en"><body><main class="m"></main></body></html>', {
  name: 'P', accessibility: true, viewport: {min: 320, max: 800, height: {min: 600, max: 900}},
  css: `body{margin:0}.m{display:block;height:100px}${css}`});
const smooth = r => r.accessibility?.warnings?.some(w => w.code === 'W_A11Y_SMOOTH_SCROLL');
const codes = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.code + ': ' + d.message);

test('a reduced-motion rule that resets scroll-behavior is not a layout change', () => {
  const r = run('html{scroll-behavior:smooth}@media (prefers-reduced-motion: reduce){html{scroll-behavior:auto}*,*::before,*::after{animation-duration:.01ms!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}');
  assert.equal(r.status, 'verified', JSON.stringify(codes(r)));
  assert.equal(smooth(r), false);
});

test('smooth scrolling turned on only without a reduced-motion preference', () => {
  const r = run('@media (prefers-reduced-motion: no-preference){html{scroll-behavior:smooth}}');
  assert.equal(r.status, 'verified', JSON.stringify(codes(r)));
  assert.equal(smooth(r), false);
});

test('smooth scrolling with no reduced-motion rule still warns', () => {
  const r = run('html{scroll-behavior:smooth}');
  assert.equal(r.status, 'verified', JSON.stringify(codes(r)));
  assert.equal(smooth(r), true);
});

test('a preference rule that changes layout stays Unknown', () => {
  assert.equal(run('@media (prefers-reduced-motion: reduce){html{scroll-behavior:auto;padding-top:10px}}').status, 'unknown');
});
