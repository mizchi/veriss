// The score bound of a shift (shiftScoreBound) must hold over Chromium's quantised geometry: layout positions in 1/64 px
// and impact rectangles enclosed in integer pixels. Shrinking flex items sit at fractional positions, where the exact
// rational area is below Chromium's (found by tools/shift-eval, seed 1 #87).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

test('the hover shift bound holds for boxes at fractional positions (shrinking flex items)', () => {
  const html = '<html lang="en"><body><main class="m"><div class="a"></div><div class="t"></div><div class="b"></div><div class="c"></div></main></body></html>';
  const css = '*{margin:0;box-sizing:border-box}html,body{display:block}.m{display:flex;flex-direction:row;align-items:flex-start;gap:6px;padding:8px}'
    + '.m>div{--w:142px;--h:78px;width:var(--w);height:var(--h);background:#99a}.t:hover{width:calc(var(--w) + 40px)}';
  const report = analyzeHTML(html, {name: 'P', css, viewport: {min: 390, max: 390, height: {min: 900, max: 900}}});
  const bounds = report.diagnostics.filter(d => d.code === 'E_LAYOUT_HOVER_SHIFT').map(d => d.scoreBound);
  assert.ok(bounds.length, JSON.stringify(report.diagnostics.map(d => d.code)));
  // Chromium 156 (Playwright 1.64.1), hovering .t at 390×900: one layout-shift entry of this value, which the enclosing
  // integer rectangles of the moved boxes give exactly (the exact rational area gives 0.00082384).
  const measured = 0.0008246527777777779;
  for (const bound of bounds) assert.ok(bound >= measured, `bound ${bound} < measured ${measured}`);
});

test('the animation window bound counts every wrap a 5 s session window can hold, starting mid-iteration', () => {
  const html = '<html lang="en"><body><main class="m"><div class="t"></div><div class="b"></div></main></body></html>';
  const window = (duration, count = 'infinite') => {
    const css = '*{margin:0;box-sizing:border-box}html,body{display:block}.m{display:block}.m>div{width:300px;height:40px;background:#99a}'
      + `@keyframes k{from{height:40px}to{height:80px}}.t{animation:k ${duration}s steps(2,jump-none) 0s ${count} normal none}`;
    const report = analyzeHTML(html, {name: 'P', css, viewport: {min: 390, max: 390, height: {min: 700, max: 700}}});
    return report.diagnostics.find(d => d.code === 'E_LAYOUT_ANIMATION_SHIFT')?.scoreBound?.window;
  };
  // Chromium 156 (Playwright 1.64.1) at 390×700, .b moving 40px twice per iteration (the step, then the wrap back):
  // the largest session window held 10 jumps at 1 s (0.05024) and 9 at 1.25 s (0.04521, frame times put one more in).
  assert.ok(window(1) >= 0.05024, String(window(1)));
  assert.ok(window(1.25) >= 0.04521, String(window(1.25)));
});
