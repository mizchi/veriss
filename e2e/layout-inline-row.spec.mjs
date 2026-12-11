// Several inline-level boxes on one line in a block (#57): inline-block and inline-flex siblings with no whitespace
// between them (a button group, badges), with collapsed spaces where the markup has them. Compare their rectangles
// and the following block before and after wrapping in Chromium, Firefox and WebKit.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const files = {Roboto: 'roboto-variable.ttf', Hebrew: 'hebrew-variable.ttf'};
const face = Object.entries(files).map(([family, file]) =>
  `@font-face{font-family:${family};src:url(data:font/ttf;base64,${readFileSync(new URL(file, fonts)).toString('base64')});font-weight:100 900}`).join('');
const reset = '*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}';
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
// WebKit rounds positions to 1/64px (LayoutUnit); text the model measures may be up to 1/4px wider in Firefox (and a
// box after it starts that much later).
const textSlack = 0.5;
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: Object.fromEntries(Object.entries(files).map(([family, file]) => [family, {file: new URL(file, fonts).pathname}]))}); });
const font = (size, lineHeight) => ({family: 'Roboto', size, lineHeight, weight: 400});
const label = content => ({text: {font: font(14, 20), content}, wrap: 'one-line'});

async function compare(page, {html, css, widths, boxes, expected}) {
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'Case', css: reset + css, viewport: {min: Math.min(...widths), max: Math.max(...widths), height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes}));
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).toBe(expected);
  let compared = 0;
  for (const width of widths) {
    await page.setViewportSize({width, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}${reset}${css}</style></head><body>${html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const rows = report.sizes.filter(s => s.rect && holds(s.range, width) && !s.box.includes('::') && s.path.split('/').slice(1).every(seg => /^\d+$/.test(seg)));
    for (const row of rows) {
      const indices = row.path.split('/').slice(2).map(Number);
      const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, indices);
      const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(textSlack);
      compared++;
    }
  }
  // (An Unknown analysis may decide no rectangle at all.)
  if (expected !== 'unknown') expect(compared).toBeGreaterThan(0);
}

const parent = '.p{font-size:16px;line-height:24px}';
const button = '.c{font-size:14px;line-height:20px;padding:6px 12px;border:1px solid #000}';
// Followed by a block, so the line's height shows in where the next box starts.
const row = inner => `<div class="p">${inner}</div><div class="n" style="height:10px"></div>`;
const three = row('<div class="c a">Save</div><div class="c b">Cancel</div><div class="c d">Delete</div>');
const threeBoxes = {'.a': label('Save'), '.b': label('Cancel'), '.d': label('Delete')};
const flexItems = row('<div class="c a"><span class="t a1">Save</span></div><div class="c b"><span class="t b1">Cancel</span></div>');
const flexBoxes = {'.a1': label('Save'), '.b1': label('Cancel')};
const cases = [
  {name: 'three inline-blocks', css: `${parent}${button}.c{display:inline-block}`, html: three, boxes: threeBoxes},
  ...['center', 'right', 'end'].map(align => ({name: `three inline-blocks, text-align ${align}`, css: `${parent}${button}.p{text-align:${align}}.c{display:inline-block}`, html: three, boxes: threeBoxes})),
  {name: 'inline-blocks with horizontal margins', css: `${parent}${button}.c{display:inline-block;margin:0 8px 0 4px}`, html: three, boxes: threeBoxes},
  // Different top padding: the boxes sit on one baseline, so the one with less padding above its text sits lower.
  {name: 'inline-blocks of different padding on one baseline', css: `${parent}${button}.c{display:inline-block}.a{padding-top:9px}.b{padding-top:14px;padding-bottom:3px}.d{border-top-width:5px}`, html: three, boxes: threeBoxes},
  {name: 'inline-flex boxes with a text item each', css: `${parent}${button}.c{display:inline-flex}.t{display:block}`, html: flexItems, boxes: flexBoxes},
  {name: 'inline-flex boxes of fixed heights, items centred', css: `${parent}${button}.c{display:inline-flex;align-items:center;padding:0 12px}.a{height:34px}.b{height:44px}.t{display:block}`, html: flexItems, boxes: flexBoxes},
  // Whitespace between the boxes at font-size 0 is a space of no width (with no letter-spacing).
  {name: 'inline-blocks with whitespace between them in a font-size 0 parent', css: `.p{font-size:0px;line-height:0px}${button}.c{display:inline-block}`, html: row('<div class="c a">Save</div> <div class="c b">Cancel</div>\n<div class="c d">Delete</div>'), boxes: threeBoxes},
  // A closed details renders only its summary: alone on its line, its hidden sibling does not lower it.
  {name: 'a closed details: the summary alone', css: `${parent}${button}details.p{display:block}summary.c{display:inline-block}.b{padding-top:14px}`, html: '<details class="p"><summary class="c a">Save</summary><div class="c b">Cancel</div></details><div class="n" style="height:10px"></div>', boxes: {'.a': label('Save'), '.b': label('Cancel')}},
  {name: 'an inline-block next to an inline-flex box', css: `${parent}${button}.a{display:inline-block}.b{display:inline-flex;padding-top:10px}.t{display:block}`, html: row('<div class="c a">Save</div><div class="c b"><span class="t b1">Cancel</span></div>'), boxes: {'.a': label('Save'), '.b1': label('Cancel')}},
];
for (const c of cases) test(`inline row, ${c.name}: rectangles match the browser`, async ({page}) => { await compare(page, {...c, widths: [320, 360, 500, 800], expected: 'verified'}); });

// Where the boxes do not fit on the line they wrap (a soft wrap opportunity between two atomic inlines): a box goes to
// the next line when its margin box does not fit after the others, each line is aligned by text-align, and a box wider
// than the line starts at its start. Widths from 90px (every box alone on its line) to 320px (one line).
// Boxes of px width break exactly where the browsers do: verified. A box sized by its text is up to 1/16px wider than
// in the browsers, so near each break the analysis cannot tell, and a range of widths across a break is Unknown.
const wrapWidths = [90, 130, 150, 180, 200, 320];
const many = row('<div class="c a">Save</div><div class="c b">Cancel</div><div class="c d">Delete</div><div class="c a">Save</div>');
const sized = '.a{width:60px}.b{width:76px}.d{width:70px}';
const wraps = [
  {name: 'px-wide inline-blocks', css: `${parent}${button}.c{display:inline-block}${sized}`, html: many, boxes: threeBoxes},
  ...['center', 'right'].map(align => ({name: `px-wide inline-blocks, text-align ${align}`, css: `${parent}${button}.p{text-align:${align}}.c{display:inline-block}${sized}`, html: many, boxes: threeBoxes})),
  {name: 'px-wide inline-blocks with margins (the end margin counts)', css: `${parent}${button}.c{display:inline-block;margin:0 10px 0 2px}${sized}`, html: many, boxes: threeBoxes},
  {name: 'px-wide inline-flex boxes', css: `${parent}${button}.c{display:inline-flex}.t{display:block}.a{width:60px}.b{width:76px}`, html: flexItems, boxes: flexBoxes},
  // (It overflows the narrower lines: violated, and placed where the browsers place it.)
  {name: 'a px-wide box wider than the line, centred lines', css: `${parent}${button}.p{text-align:center}.c{display:inline-block}${sized}.b{width:110px}`, html: many, boxes: threeBoxes, expected: 'violated'},
  {name: 'inline-blocks sized by their text (Unknown near each break)', css: `${parent}${button}.c{display:inline-block}`, html: many, boxes: threeBoxes, expected: 'unknown'},
  {name: 'inline-blocks sized by their text, text-align center', css: `${parent}${button}.p{text-align:center}.c{display:inline-block}`, html: many, boxes: threeBoxes, expected: 'unknown'},
];
for (const c of wraps) test(`inline row that wraps, ${c.name}: rectangles match the browser`, async ({page}) => { await compare(page, {widths: wrapWidths, expected: 'verified', ...c}); });

const spaced = row(' \t<div class="c a">Save</div> \n <!-- split --> \t<div class="c b">Cancel</div><div class="c d">Delete</div> ');
const spacedCSS = `${parent}${button}.c{display:inline-block;width:80px}`;
for (const c of [
  {name: 'collapsed whitespace and adjacent boxes', css: spacedCSS, widths: [320, 500]},
  {name: 'nowrap and centered', css: spacedCSS + '.p{white-space:nowrap;text-align:center}', widths: [320, 500]},
  {name: 'word- and letter-spacing on the parent', css: spacedCSS + '.p{word-spacing:2.25px;letter-spacing:1.5px}.c{word-spacing:normal;letter-spacing:normal}', widths: [320, 500]},
  {name: 'the space is dropped at a wrap', css: spacedCSS + '.c{width:165px}', widths: [320, 330]},
]) test(`inline row with space, ${c.name}: rectangles match the browser`, async ({page}) => {
  await compare(page, {...c, html: spaced, boxes: threeBoxes, expected: 'verified'});
});

// Compare the child rectangles and the start of the next block on both sides of a wrap.
for (const c of [
  {name: 'different baseline offsets on every line', css: `${parent}${button}.c{display:inline-block}${sized}.a{padding-top:9px}.b{padding-top:14px;padding-bottom:3px}.d{border-top-width:5px}`, html: many, boxes: threeBoxes, widths: [90, 130, 150, 180, 200, 320]},
  {name: 'different line-heights using the same rounded font metrics', css: `${parent}${button}.c{display:inline-block}${sized}.b{line-height:24px}`, html: many, boxes: {...threeBoxes, '.b': {text: {font: font(14, 24), content: 'Cancel'}, wrap: 'one-line'}}, widths: [90, 150, 200, 320]},
  {name: 'regular and bold from one variable font', css: `${parent}${button}.c{display:inline-block}${sized}.b{font-weight:700}`, html: many, boxes: {...threeBoxes, '.b': {text: {font: {...font(14, 20), weight: 700}, content: 'Cancel'}, wrap: 'one-line'}}, widths: [90, 150, 200, 320]},
  {name: 'negative px and positive percentage vertical-align', css: `${parent}${button}.c{display:inline-block;padding-block:12px}${sized}.a{vertical-align:-4px}.b{vertical-align:20%}`, html: many, boxes: threeBoxes, widths: [90, 150, 200, 320]},
  {name: 'top and bottom of a line established by a padded box', css: `${parent}${button}.c{display:inline-block}${sized}.a{padding-top:17px}.b{vertical-align:top}.d{vertical-align:bottom}`, html: three, boxes: threeBoxes, widths: [230, 320]},
  {name: 'two font sizes whose ascent and descent are whole pixels', css: `${parent}${button}.c{display:inline-block;width:630px}.a{font-size:512px;line-height:600px}.b{font-size:1024px;line-height:1200px}`, html: row('<div class="c a">I</div><div class="c b">I</div>'), boxes: {'.a': {text: {font: font(512, 600), content: 'I'}, wrap: 'one-line'}, '.b': {text: {font: font(1024, 1200), content: 'I'}, wrap: 'one-line'}}, widths: [800, 1280]},
  {name: 'two different font files whose ascent and descent are whole pixels', css: `${parent}${button}.c{display:inline-block;width:380px}.a{font-size:512px;line-height:600px}.b{font-family:Hebrew;font-size:250px;line-height:350px}`, html: row('<div class="c a">I</div><div class="c b">א</div>'), boxes: {'.a': {text: {font: font(512, 600), content: 'I'}, wrap: 'one-line'}, '.b': {text: {font: {...font(250, 350), family: 'Hebrew'}, content: 'א'}, wrap: 'one-line'}}, widths: [700, 800]},
]) test(`inline row baseline, ${c.name}: rectangles match the browser`, async ({page}) => {
  await compare(page, {...c, expected: 'verified'});
});
