// The score bound of a shift (shiftScoreBound) must hold over Chromium's quantised geometry: layout positions in 1/64 px
// and impact rectangles enclosed in integer pixels. Shrinking flex items sit at fractional positions, where the exact
// rational area is below Chromium's (found by tools/shift-eval, seed 1 #87).
import test from 'node:test';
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
