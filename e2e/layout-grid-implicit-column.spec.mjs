// A grid with no explicit columns (grid-template-columns: none, no grid-template-areas) flowing by rows puts its items
// in one implicit column sized by grid-auto-columns, auto by default: minmax(auto, auto) (Grid §7.6, §12). With
// justify-content: normal it stretches to the container, or to the widest minimum contribution of its items where that
// is wider (the grid overflows); with justify-content: start it is the max-content width capped by the container.
// Every rectangle the analysis decides is the browser's, in Chromium, Firefox and WebKit
// (packages/veriss/test/grid-implicit-column.test.mjs). Nested in a content-sized column or a flex item, such a grid is
// as narrow as its items' minimum contributions (min-content) and as wide as their max-content contributions. What would add columns or size the implicit one otherwise
// (grid-auto-columns, grid-auto-flow: column, an item placed past column 1, grid-template-areas, a generated item, text
// with no measured width) stays Unknown.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
const reset = '*{box-sizing:border-box}body{margin:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid}.a,.b{display:block;height:20px}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}';
const w = '<div class="w"><i></i><i></i><i></i></div>'; // min-content 60px, max-content 190px

export const cases = [
  // A single-line column flex item: the widest contribution of its items plus its padding and border, as a block.
  ...[
    ['a column flex item in a min-content column', '.s{grid-template-columns:min-content 1fr}'],
    ['a column flex item in a max-content column', '.s{grid-template-columns:max-content 1fr}'],
    ['a column flex item in a narrow bare fr column', '.s{grid-template-columns:1fr 1fr;width:150px}'],
    ['a padded column flex item in a min-content column', '.s{grid-template-columns:min-content 1fr}.cf{padding:0 10px;border:2px solid}'],
    ['a centring column flex item in a max-content column', '.s{grid-template-columns:max-content 1fr}.cf{align-items:center}'],
    ['a column flex item with a margin on its item', '.s{grid-template-columns:min-content 1fr}.cf .w{margin:0 15px}'],
  ].map(([name, css]) => ({name, css: '.cf{display:flex;flex-direction:column;gap:6px}.k{width:100px;height:4px}' + css, html: `<div class="cf">${w}<div class="k"></div></div><div class="a"></div>`})),
  // A row flex item that may grow and shrink contributes its content, whatever its flex-basis.
  ...['1', '1 1 100px', '1 1 300px'].flatMap(flex => ['min-content', 'max-content'].map(col => ({name: `a flex: ${flex} item in a ${col} column`,
    css: `.s{grid-template-columns:${col} 1fr}.rf{display:flex;gap:12px}.rf .t{flex:${flex}}.rf .v{width:50px;height:4px;flex:none}`, html: `<div class="rf"><div class="t">${w}</div><div class="v"></div></div><div class="a"></div>`}))),
  ...[['two flex: 1 items', '.rf .t,.rf .v{flex:1}'], ['flex: 1 and flex: 2 items', '.rf .t{flex:1}.rf .v{flex:2}']].flatMap(([name, css]) => ['min-content', 'max-content'].map(col => ({name: `${name} in a ${col} column`,
    css: `.s{grid-template-columns:${col} 1fr}.rf{display:flex;gap:12px}.rf .v{width:50px;height:4px}${css}`, html: `<div class="rf"><div class="t">${w}</div><div class="v"></div></div><div class="a"></div>`}))),
  // Items counted in the column the grid places them in: by a named area, locked to a row, or with both lines.
  ...[
    ['an item placed by a named area in a min-content column', ".s{grid-template-areas:'side head' 'side main';grid-template-columns:min-content 1fr;grid-template-rows:10px 10px}.x{grid-area:side}.y{grid-area:head}.z{grid-area:main}", `<div class="f x">${w}</div><div class="f y"></div><div class="f z"></div>`],
    ['items placed by named areas out of document order in bare fr columns', ".s{grid-template-areas:'a b';grid-template-columns:1fr 1fr;width:100px}.x{grid-area:b}.y{grid-area:a}", `<div class="f x">${w}</div><div class="f y"></div>`],
    ['an item locked to row 2 in a max-content column', '.s{grid-template-columns:max-content 1fr}.x{grid-row:2}', `<div class="f"></div><div class="f"></div><div class="f x">${w}</div>`],
    ['an item with both lines placed before the auto items', '.s{grid-template-columns:min-content min-content;justify-content:start}.x{grid-row:1;grid-column:2}.b1{width:30px}.b2{width:80px}', `<div class="f b1"></div><div class="f x">${w}</div><div class="f b2"></div>`],
    ['an auto item after an item placed by grid-column', '.s{grid-template-columns:min-content min-content;justify-content:start}.a1{grid-column:1;width:50px}.b2{width:100px}', '<div class="f a1"></div><div class="f b2"></div>'],
    ['an item whose padding a media query changes, beside a px column', '.s{grid-template-columns:100px 1fr}.x{padding:0 24px}@media (max-width:450px){.x{padding:0 4px}}', `<div class="f"></div><div class="f x">${w}</div>`],
  ].map(([name, css, html]) => ({name, css: '.s{column-gap:10px}.f{min-height:4px}' + css, html})),
  {name: 'an empty flex: 1 track in a min-content column', css: '.s{grid-template-columns:min-content 1fr}.rf{display:flex;gap:12px}.rf .t{flex:1;height:6px}.rf .v{width:50px;height:4px;flex:none}', html: '<div class="rf"><div class="t"></div><div class="v"></div></div><div class="a"></div>'},
  {name: 'gap only: one stretched column', css: '.s{gap:24px;padding:16px}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'margins and padding on the items', css: '.s{row-gap:8px}.a{margin:0 12px;padding:0 7px}.b{margin-left:30px}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'an item wider than the container widens the column', css: '.s{gap:10px}.b{width:450px}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'columns from a media query only', css: '.s{gap:10px}@media (min-width:500px){.s{grid-template-columns:minmax(0,1fr) 120px}}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'place-items: center in a fixed-size button', css: '.s{place-items:center;width:36px;height:36px;padding:0;border:1px solid #000}.s svg{display:block;width:18px;height:18px}.s .hide{display:none}', html: '<svg viewBox="0 0 20 20"></svg><svg class="hide" viewBox="0 0 20 20"></svg>'},
  {name: 'justify-items: end', css: '.s{justify-items:end;gap:4px}.a{width:70px}.b{width:90px}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'justify-content: start: the max-content width', css: '.s{justify-content:start}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'an inline-grid item, blockified', css: '.s{gap:6px}.s .g{display:inline-grid;height:10px}', html: '<div class="g"><div class="a"></div></div><div class="b"></div>'},
  // A px width is an item's minimum contribution whatever its min-width or overflow (Grid §6.6).
  {name: 'a 450px item with min-width: 0 widens the column', css: '.s{gap:10px}.b{width:450px;min-width:0}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'a 450px item with min-width: 10px widens the column', css: '.b{width:450px;min-width:10px}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'a 450px overflow: hidden item widens the column', css: '.b{width:450px;overflow:hidden}', html: '<div class="a"></div><div class="b"></div>'},
  // A nested grid with no columns is as narrow as its items' minimum contributions (min-content): a min-width, or a
  // scroll container's 0 with an auto width; a px width counts in full; overflow: clip is not a scroll container.
  ...[
    ['min-content column, overflow: hidden item', 'grid-template-columns:min-content 1fr', '.s .a{overflow:hidden}'],
    ['min-content column, overflow: clip item', 'grid-template-columns:min-content 1fr', '.s .a{overflow:clip}'],
    ['min-content column, min-width: 0 item', 'grid-template-columns:min-content 1fr', '.s .a{min-width:0}'],
    ['min-content column, min-width: 20px item', 'grid-template-columns:min-content 1fr', '.s .a{min-width:20px;margin:0 7px}'],
    ['min-content column, min-width: 0 and a 30px sibling', 'grid-template-columns:min-content 1fr', '.s .a{min-width:0}.s .b{width:30px}'],
    ['min-content column, overflow: hidden with a px width', 'grid-template-columns:min-content 1fr', '.s .a{overflow:hidden;width:100px}'],
    ['1fr 3fr in 100px, overflow: hidden item', 'grid-template-columns:1fr 3fr;width:100px', '.s .a{overflow:hidden}'],
    ['fit-content(10px) column, overflow: hidden item', 'grid-template-columns:fit-content(10px) 1fr', '.s .a{overflow:hidden}'],
    ['a 40px grid holding one with an overflow: hidden item', 'width:40px', '.s .a{overflow:hidden}'],
  ].map(([name, outer, css]) => ({name: `nested: ${name}`, css: `.o{display:grid;${outer}}.s .a{height:auto}${css}`, html: `<div class="a">${w}</div><div class="b"></div>`, outer: true})),
  {name: 'nested: a grid item that is a no-column grid with an overflow: hidden item', css: '.o{display:grid;grid-template-columns:min-content 1fr}.s .n{display:grid}.s .n .a{overflow:hidden;height:auto}', html: `<div class="n"><div class="a">${w}</div></div><div class="b"></div>`, outer: true},
  {name: 'nested: a flex item with an overflow: hidden item', css: '.o{display:flex}.o .c{flex:none;width:250px}.s .a{overflow:hidden;height:auto}', html: `<div class="a">${w}</div><div class="b"></div>`, outer: true},
];
export const unknowns = [
  {name: 'an item spanning a column sized from its items', css: ".s{grid-template-areas:'t t' 'a b';grid-template-columns:min-content 1fr}.x{grid-area:t}", html: `<div class="a x">${w}</div><div class="a"></div><div class="a"></div>`},
  // A flex item that may not grow, sized by flex-basis: Chromium clamps its contribution to the basis (100px max-content
  // for three 60px items with flex-basis: 30px), Firefox and WebKit do not (190px).
  {name: 'a flex item that may not grow, sized by flex-basis', css: '.s{grid-template-columns:max-content 1fr}.w i{flex-basis:30px}', html: `<div class="a">${w}</div><div class="b"></div>`},
  {name: 'grid-auto-columns', css: '.s{grid-auto-columns:100px}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'grid-auto-flow: column', css: '.s{grid-auto-flow:column}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'an item in column 2', css: '.b{grid-column:2}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'grid-template-areas without columns', css: '.s{grid-template-areas:"x" "y"}', html: '<div class="a"></div><div class="b"></div>'},
  {name: 'a generated ::before item', css: '.s::before{content:"a long generated label"}', html: '<div class="a"></div>'},
  {name: 'text with no measured width', css: '', html: '<div class="a">Some words</div>'},
  {name: 'a nested grid item with a percentage min-width', css: '.o{display:grid;grid-template-columns:min-content 1fr}.s .a{min-width:10%}', html: '<div class="a"></div>', outer: true},
];

for (const c of cases) test(c.name, async ({page}) => {
  const html = c.outer ? `<div class="o"><div class="s">${c.html}</div><div class="c"></div></div>` : `<div class="s">${c.html}</div>`, css = reset + c.css;
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css, viewport: {min: 300, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).not.toBe('unknown');
  let compared = 0;
  for (const width of [300, 400, 600]) {
    await page.setViewportSize({width, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${css}</style></head><body>${html}</body></html>`);
    for (const row of report.sizes.filter(s => s.rect && holds(s.range, width))) {
      const indices = row.path.split('/').slice(2).map(Number);
      const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, indices);
      const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(1 / 64);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(0);
});

for (const c of unknowns) test(`stays Unknown: ${c.name}`, () => {
  const report = analyzeHTML(`<html lang="en"><body>${c.outer ? `<div class="o"><div class="s">${c.html}</div><div class="c"></div></div>` : `<div class="s">${c.html}</div>`}</body></html>`, {name: 'Case', css: reset + c.css, viewport: {min: 300, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status).toBe('unknown');
});
