// Time budgets for shapes that once made the analysis take minutes. The budgets are generous (several times the time
// on a laptop) so they only catch a blow-up, not noise; each test also states the structural property whose loss
// caused it, which fails deterministically.
import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

const overlay = {name: 'overlay', inlineSize: 0, blockSize: 0}, classic = {name: 'classic', inlineSize: 15, blockSize: 15};

// An absolute scroll container (overflow-y: scroll, a viewport-relative height) holding an absolute sheet taller than
// itself, under html > body > main. The scroller returns one result per scrollbar frame, all with the region it was
// given; the parent's out-of-flow loop kept each as an ending and laid out the rest once per ending, so every ancestor
// multiplied (and the overhang judge of the sheet, which pairs every case of it with every row of it, squared that).
test('an absolute scroller with an absolute sheet under html > body > main: each ending laid out once (time budget)', () => {
  const row = '<div class="row"><div class="line"></div><div class="line"></div></div>';
  const html = `<html lang="en"><body><main><div class="pane"><div class="sheet"><div class="head"></div>${row.repeat(3)}<div class="slot"><iframe title="slot" src="about:blank"></iframe></div>${row.repeat(3)}</div></div></main></body></html>`;
  const css = '*{box-sizing:border-box}html,body{margin:0;padding:0}'
    + '.pane{width:calc(100% - 300px);height:calc(100vh - 110px);position:absolute;left:280px;top:90px;overflow-y:scroll}'
    + '.sheet{width:100%;background:#fff;position:absolute;left:0;top:0}.head{height:50px}.row{max-width:1000px;margin:25px auto;padding:0 45px}.line{height:10px;margin-bottom:12px}'
    + '.slot iframe{display:block;width:970px;height:250px;border:0}';
  const started = performance.now();
  const r = analyzeHTML(html, {name: 'P', css, viewport: {min: 1024, max: 1040, height: {min: 700, max: 702}}, integrity: true, accessibility: true,
    scrollbars: [overlay, classic], boxes: {'.pane': {overflowBlock: 'scroll'}}});
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 10000, `took ${Math.round(elapsed)} ms`);
  assert.equal(r.status, 'violated');
  assert.deepEqual([...new Set(r.diagnostics.filter(d => d.severity === 'error').map(d => `${d.code} ${d.box}`))].sort(), ['E_LAYOUT_ABSOLUTE_END .sheet', 'E_LAYOUT_ITEM_SIZE iframe@P/0/0/0/0/4/0']);
  // One row per scrollbar frame of the scroller and case, not one per duplicate layout.
  const rows = r.scrollbars.filter(s => s.box === '.pane').map(s => JSON.stringify(s));
  assert.equal(rows.length, new Set(rows).size);
});
