// Time budgets for shapes that once made the analysis take minutes. The budgets are generous (several times the time
// on a laptop) so they only catch a blow-up, not noise; each test also states the structural property whose loss
// caused it, which fails deterministically.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';
import {analyzeBoxTree} from '../src/layout/engine.mjs';
import {normalizeTree} from '../src/tree.mjs';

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

test('the combined work report includes charges from earlier profiles', () => {
  const options = {name: 'P', css: 'div{display:block}', viewport: {min: 320, max: 320}};
  const firstRoot = normalizeTree({tag: 'div', id: 'first'}, 'P').root;
  const initial = 100;
  const budget = {remaining: initial};
  const first = analyzeBoxTree(firstRoot, options, overlay, budget);
  assert.equal(first.status, 'verified');
  const afterFirst = budget.remaining;
  assert.ok(afterFirst < initial);
  // Use a larger tree in the second run so it runs out of the same shared budget.
  const large = normalizeTree({tag: 'div', children: Array.from({length: 100}, () => ({tag: 'div'}))}, 'P').root;
  const report = analyzeBoxTree(large, options, classic, budget);
  const limit = report.diagnostics.find(d => d.code === 'U_LAYOUT_LIMIT');
  assert.equal(report.status, 'unknown');
  assert.ok(limit?.work);
  assert.equal(limit.work.total, initial - budget.remaining);
  assert.equal(Object.values(limit.work.byKind).reduce((total, units) => total + units), limit.work.total);
  assert.ok(limit.work.styleMatchingByBox.some(({box}) => box === '#first'));
});

// A grid of flex cards under nested block containers. A container that is only being measured (its parent asks for its
// height) took that height from its measured rows and then laid each child out again, which measured and laid out the
// grandchildren, so every level of nesting doubled the work: six wrappers around a small grid passed the work limit.
test('each level of block nesting around a grid of flex cards adds work, not doubles it', () => {
  const css = '*{box-sizing:border-box;margin:0}html,body,.w{display:block}.grid{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}'
    + '.card{display:flex;flex-direction:column;gap:4px;padding:8px}.thumb{height:40px}.cta{display:block;width:60px;height:20px}'
    + '@media (min-width:600px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}';
  const card = {tag: 'article', classes: ['card'], children: [{tag: 'div', classes: ['thumb']}, {tag: 'div', classes: ['cta']}]};
  const work = depth => {
    let inner = {tag: 'div', classes: ['grid'], children: Array.from({length: 4}, () => structuredClone(card))};
    for (let i = 0; i < depth; i++) inner = {tag: 'div', classes: ['w'], children: [inner]};
    const budget = {remaining: 1e12};
    const r = analyzeBoxTree(normalizeTree({tag: 'html', children: [{tag: 'body', children: [inner]}]}, 'P').root,
      {name: 'P', css, viewport: {min: 320, max: 900, height: {min: 600, max: 900}}}, undefined, budget);
    assert.equal(r.status, 'verified', `depth ${depth}`);
    return 1e12 - budget.remaining;
  };
  // (Doubling made it 16 times; measured 2.4 times.)
  const [shallow, deep] = [work(2), work(6)];
  assert.ok(deep < 4 * shallow, `depth 2: ${shallow}, depth 6: ${deep}`);
});

// The same grid under more wrappers: every wrapper measures its child and then lays it out, so each box below was
// measured once per wrapper above it (work quadratic in the depth). A measurement with the same inputs is now solved
// once, whatever the wrappers' own heights and places.
test('the work grows about linearly with the depth of block nesting', () => {
  const css = '*{box-sizing:border-box;margin:0}html,body,.w{display:block}.grid{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}'
    + '.card{display:flex;flex-direction:column;gap:4px;padding:8px}.thumb{height:40px}.cta{display:block;width:60px;height:20px}'
    + '@media (min-width:600px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}';
  const card = {tag: 'article', classes: ['card'], children: [{tag: 'div', classes: ['thumb']}, {tag: 'div', classes: ['cta']}]};
  const work = depth => {
    let inner = {tag: 'div', classes: ['grid'], children: Array.from({length: 4}, () => structuredClone(card))};
    for (let i = 0; i < depth; i++) inner = {tag: 'div', classes: ['w'], children: [inner]};
    const budget = {remaining: 1e12};
    const r = analyzeBoxTree(normalizeTree({tag: 'html', children: [{tag: 'body', children: [inner]}]}, 'P').root,
      {name: 'P', css, viewport: {min: 320, max: 900, height: {min: 600, max: 900}}}, undefined, budget);
    assert.equal(r.status, 'verified', `depth ${depth}`);
    return 1e12 - budget.remaining;
  };
  // (Measured once per wrapper above it: 4.5 times; measured: 2.4 times.)
  const [twenty, forty] = [work(20), work(40)];
  assert.ok(forty < 3 * twenty, `depth 20: ${twenty}, depth 40: ${forty}`);
});
