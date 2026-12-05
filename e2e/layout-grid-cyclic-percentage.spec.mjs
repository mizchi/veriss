// A percentage width nested in a box sized from its content is cyclic (CSS Sizing 3 §5.2.1). For that box's min- and
// max-content contributions a non-replaced box with a percentage (or calc() with one) width counts as width: auto, and
// the percentage then resolves against the sized box. A <button> is not compressible here (§5.2.2): measured in
// Chromium, Firefox and WebKit, a width: 100% button contributes its content, while input, textarea, img contribute
// zero and select differs in WebKit (those stay Unknown). Negative px inline margins subtract from a block child's or
// grid item's contribution (the widest, at least 0, wins), and a stretched grid item with them is its area less both
// margins, offset by its start margin. Every rectangle the analysis decides is the browser's
// (packages/veriss/test/grid-cyclic-percentage.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
const reset = '*{box-sizing:border-box}body{margin:0;display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid}.a{display:block;height:20px}'
  + '.b{display:flex;width:100%;min-height:10px;padding:0 16px;border:0;margin:0;font:inherit}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}';
const w = '<div class="w"><i></i><i></i><i></i></div>'; // min-content 60px, max-content 190px
const button = `<button class="b">${w}</button>`; // min-content 92px, max-content 222px

export const cases = [
  {name: 'a width: 100% button widens an implicit column', css: '.s{width:50px}', html: `<div class="a">${button}</div>`},
  {name: 'a width: 100% div widens an implicit column', css: '.s{width:50px}.b{display:flex}', html: `<div class="a"><div class="b">${w}</div></div>`},
  {name: 'a width: 100% button in a stretched implicit column', css: '.s{gap:18px}', html: `<div class="a">${button}</div><div class="a"></div>`},
  {name: 'a width: 100% button, justify-content: start (max-content)', css: '.s{justify-content:start}', html: `<div class="a">${button}</div>`},
  {name: 'a calc(50% + 10px) button', css: '.s{width:50px}.b{width:calc(50% + 10px)}', html: `<div class="a">${button}</div>`},
  {name: 'a width: 100% button with max-width: 70px', css: '.s{width:50px}.b{max-width:70px}', html: `<div class="a">${button}</div>`},
  {name: 'a width: 100% button with min-width: 120px', css: '.s{width:50px}.b{min-width:120px}', html: `<div class="a">${button}</div>`},
  {name: 'a width: 100% button in a min-content column', css: '.s{grid-template-columns:min-content 1fr}', html: `<div class="a">${button}</div><div class="a"></div>`},
  {name: 'a width: 100% button in a max-content column', css: '.s{grid-template-columns:max-content 1fr}', html: `<div class="a">${button}</div><div class="a"></div>`},
  {name: 'a width: 100% button in a 1fr column of a narrow grid', css: '.s{grid-template-columns:1fr;width:50px}', html: `<div class="a">${button}</div>`},
  {name: 'a width: 100% button, content-box', css: '.s{width:50px}.b{box-sizing:content-box}', html: `<div class="a">${button}</div>`},
  // A flex item's content size suggestion (its min-content width) counts a percentage-width child as auto too, also in a
  // px- or percentage-width item.
  {name: 'flex: an auto item with a width: 100% button', css: '.s{display:flex;width:50px}', html: `<div class="a">${button}</div>`},
  {name: 'flex: a px-width item shrinks to a percentage-width child\'s content', css: '.s{display:flex;width:300px}.a{width:200px}.k{width:50%}.k i{display:block;width:150px;height:4px}.z{flex:none;width:200px;height:20px}', html: '<div class="a"><div class="k"><i></i></div></div><div class="z"></div>'},
  {name: 'flex: a percentage-width item with an empty percentage-width child', css: '.s{display:flex;width:300px}.a{width:90%}.k{width:50%;height:3px}.z{flex:none;width:50px;height:20px}', html: '<div class="a"><div class="k"></div></div><div class="z"></div>'},
  // Negative inline margins.
  {name: 'negative margins on an item of a narrow implicit column', css: '.s{width:50px}.a{margin:0 -16px}', html: `<div class="a">${button}</div>`},
  {name: 'negative margins beyond the content', css: '.s{width:50px}.a{margin:0 -100px}', html: `<div class="a">${button}</div>`},
  {name: 'negative margins in a padded implicit column (a full-bleed panel)', css: '.s{gap:18px;padding:0 16px}.a.x{margin-inline:-16px}', html: `<div class="a x">${button}</div><div class="a"></div>`},
  {name: 'unequal negative margins on a grid item of px and fr columns', css: '.s{grid-template-columns:100px 1fr;column-gap:10px}.x{margin:0 -20px 0 -10px}', html: '<div class="a"></div><div class="a x"></div>'},
  {name: 'a negative margin on a block child inside an implicit column item', css: '.s{width:50px}.n{margin:0 -16px}', html: `<div class="a"><div class="n">${button}</div></div>`},
  {name: 'a negative margin on a block child, a min-content column', css: '.s{grid-template-columns:min-content 1fr}.n{margin:0 -100px}', html: `<div class="a"><div class="n">${button}</div><div style="width:40px;height:2px"></div></div><div class="a"></div>`},
  {name: 'negative margins on an item of a nested grid in a min-content column', css: '.s{grid-template-columns:min-content 1fr}.n{display:grid}.n .a{margin:0 -16px}', html: `<div class="n"><div class="a">${button}</div></div><div class="a"></div>`},
  // Inline-size containment: the contained box contributes its padding and border (and min-width), not its content.
  ...[['container-type: inline-size, width: 100%', '.p{width:100%;container-type:inline-size}'], ['container-type: inline-size, auto width', '.p{container-type:inline-size}'],
    ['container-type: size', '.p{container-type:size;height:10px}'], ['container-type: inline-size with min-width', '.p{width:100%;container-type:inline-size;min-width:40px}'],
    ['container-type: inline-size with padding', '.p{width:100%;container-type:inline-size;padding:0 6px}'], ['container-type on the grid item', '.s>.a{container-type:inline-size}']]
    .flatMap(([name, css]) => [
      {name: `${name}, justify-content: start`, css: `.s{justify-content:start}.p{min-height:3px}${css}`, html: `<div class="a"><div class="p">${w}</div></div>`},
      {name: `${name}, a min-content column`, css: `.s{grid-template-columns:min-content 1fr}.p{min-height:3px}${css}`, html: `<div class="a"><div class="p">${w}</div></div><div class="a"></div>`},
      {name: `${name}, a flex item`, css: `.s{display:flex;width:50px}.p{min-height:3px}${css}`, html: `<div class="a"><div class="p">${w}</div></div>`},
    ]),
  // contain-intrinsic-width (or the inline value of contain-intrinsic-size) is the contained box's content width.
  ...[['contain-intrinsic-width', 'contain-intrinsic-width:100px'], ['contain-intrinsic-inline-size', 'contain-intrinsic-inline-size:80px'], ['contain-intrinsic-size', 'contain-intrinsic-size:100px 20px'],
    ['contain-intrinsic-width with padding', 'contain-intrinsic-width:100px;padding:0 6px'], ['contain-intrinsic-width, content-box', 'contain-intrinsic-width:100px;padding:0 6px;box-sizing:content-box'],
    ['contain-intrinsic-width with max-width', 'contain-intrinsic-width:100px;max-width:50px'], ['contain-intrinsic-width with min-width', 'contain-intrinsic-width:100px;min-width:150px']]
    .flatMap(([name, css]) => [
      {name: `${name}, justify-content: start`, css: `.s{justify-content:start}.p{container-type:inline-size;min-height:3px;${css}}`, html: `<div class="a"><div class="p">${w}</div></div>`},
      {name: `${name}, a min-content column`, css: `.s{grid-template-columns:min-content 1fr}.p{container-type:inline-size;min-height:3px;${css}}`, html: `<div class="a"><div class="p">${w}</div></div><div class="a"></div>`},
    ]),
  ...[['', 'an absolute contained box shrinks to contain-intrinsic-width'], ['padding:0 6px', 'an absolute contained box with padding shrinks to contain-intrinsic-width']]
    .map(([css, name]) => ({name, css: `.s{display:block;position:relative;height:50px}.a{position:absolute;left:0;top:0;container-type:inline-size;contain-intrinsic-width:100px;${css}}`, html: `<div class="a">${w}</div>`})),
  // container-type: size: the block value of contain-intrinsic-size is the content height.
  ...[['', 'container-type: size with contain-intrinsic-size'], ['padding:3px 0', 'container-type: size with contain-intrinsic-size and padding']]
    .map(([css, name]) => ({name, css: `.s{justify-content:start}.p{container-type:size;contain-intrinsic-size:100px 20px;${css}}`, html: `<div class="a"><div class="p">${w}</div></div>`})),
  // Negative em and rem margins resolve as px ones do.
  {name: 'negative em margins on a grid item', css: '.s{grid-template-columns:100px 1fr;font-size:10px}.x{margin:0 -1.5em}', html: '<div class="a"></div><div class="a x"></div>'},
  {name: 'negative rem margins on a grid item', css: 'html{font-size:10px}.s{grid-template-columns:100px 1fr}.x{margin:0 -1.5rem}', html: '<div class="a"></div><div class="a x"></div>'},
  // A <button> grid item stretches as a block does (an inline-block one is blockified).
  ...[['a button', ''], ['a display: grid button', '.x{display:grid}']]
    .map(([name, css]) => ({name: `${name} grid item with negative margins`, css: `.s{grid-template-columns:100px 1fr}.x{margin:0 -16px;width:auto}${css}`, html: `<div class="a"></div><button class="b x">${w}</button>`})),
  {name: 'a button grid item with negative margins and wide content', css: '.s{grid-template-columns:100px 1fr}.x{margin:0 -16px;width:auto}.x i{display:block;width:400px;height:4px}', html: '<div class="a"></div><button class="b x"><i></i></button>'},
];
export const unknowns = [
  // A contained column flex item with contain-intrinsic-height: 30px tall in all three browsers; its flex base size from
  // that length is not modeled.
  ...['', '.a{flex:0 0 auto}', '.s{height:200px}.a{min-height:0}'].map(css => ({name: `a contained column flex item with contain-intrinsic-height ${css}`, css: `.s{display:flex;flex-direction:column}.a{min-height:5px;height:auto;container-type:size;contain-intrinsic-height:30px}${css}`, html: `<div class="a">${w}</div><div class="a"></div>`})),
  // Containment does not apply to display: contents (its content counts: 60px), and a contained grid with explicit
  // tracks, list item or button is not modeled (the tracks count in Chromium and WebKit, not in Firefox).
  {name: 'display: contents with container-type in a min-content column', css: '.s{grid-template-columns:min-content 1fr}.p{display:contents;container-type:inline-size}', html: `<div class="a"><div class="p">${w}</div></div><div class="a"></div>`},
  ...[['a contained grid with explicit tracks', '.p{display:grid;grid-template-columns:100px 100px}', '<div class="p"><i></i><i></i></div>'], ['a contained list item', '.p{display:list-item}', `<div class="p">${w}</div>`],
    ['a contained button', '.p{display:flex;font:inherit}', `<button class="p">${w}</button>`], ['contain-intrinsic-width: auto 100px', '.p{contain-intrinsic-width:auto 100px}', `<div class="p">${w}</div>`]]
    .map(([name, css, html]) => ({name, css: `.s{justify-content:start}.p{container-type:inline-size;min-height:3px}${css}`, html: `<div class="a">${html}</div>`})),
  ...['block', 'inline-block'].map(display => ({name: `a display: ${display} button grid item with negative margins`, css: `.s{grid-template-columns:100px 1fr}.x{margin:0 -16px;width:auto;display:${display}}`, html: `<div class="a"></div><button class="b x">${w}</button>`})),
  ...['inline-size', 'size', 'strict'].map(contain => ({name: `contain: ${contain}`, css: `.s{justify-content:start}.p{contain:${contain}}`, html: `<div class="a"><div class="p">${w}</div></div>`})),
  {name: 'a width: 100% input', css: '.s{width:50px}', html: '<div class="a"><input style="width:100%"></div>'},
  {name: 'a width: 100% textarea', css: '.s{width:50px}', html: '<div class="a"><textarea style="width:100%"></textarea></div>'},
  {name: 'a percentage min-width', css: '.s{width:50px}.b{min-width:10%}', html: `<div class="a">${button}</div>`},
  {name: 'a grid item\'s own percentage width', css: '.s{width:50px}.a{width:100%}', html: `<div class="a">${w}</div>`},
  {name: 'a negative margin on a flex item', css: '.s{width:50px}.f{display:flex}.f .n{margin:0 -16px}', html: `<div class="a"><div class="f"><div class="n">${w}</div></div></div>`},
  {name: 'a negative margin on a start-aligned grid item', css: '.a{margin:0 -16px;justify-self:start}', html: `<div class="a">${w}</div>`},
  {name: 'a negative margin on a px-width grid item', css: '.a{margin:0 -16px;width:40px}', html: '<div class="a"></div>'},
];

for (const c of cases) test(c.name, async ({page}) => {
  const html = `<div class="s">${c.html}</div>`, css = reset + c.css;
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
  const report = analyzeHTML(`<html lang="en"><body><div class="s">${c.html}</div></body></html>`, {name: 'Case', css: reset + c.css, viewport: {min: 300, max: 600, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}]});
  expect(report.status).toBe('unknown');
});
