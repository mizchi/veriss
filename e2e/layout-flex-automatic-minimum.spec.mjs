// The automatic minimum of a row flex item with a specified width (CSS Flexbox 1 §4.5: min(the width, the content's
// min-content width)), a percentage width (min(the share, the content)), proportional percentage shrink weights and a
// clipping (overflow: hidden) item's max-content base, against Chromium, Firefox and WebKit: every rectangle the
// analysis decides is the browser's, and E_LAYOUT_TRACKS holds exactly where the row's items reach past it.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const reset = '*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}';
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
// WebKit rounds positions to 1/64px (LayoutUnit).
const tolerance = 2 / 64 + 1e-9;

async function compare(page, {html, css, widths, boxes, expected, head = '', slack = tolerance}) {
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css: reset + css, viewport: {min: Math.min(...widths), max: Math.max(...widths), height: {min: 400, max: 400}}, ...(boxes ? {boxes} : {})});
  expect(report.status, JSON.stringify(report.diagnostics.filter(d => d.severity !== 'info').map(d => d.message))).toBe(expected);
  const overflow = report.diagnostics.filter(d => d.code === 'E_LAYOUT_TRACKS' && d.box === '.row');
  let compared = 0;
  for (const width of widths) {
    await page.setViewportSize({width, height: 400});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${head}${reset}${css}</style></head><body>${html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const rows = report.sizes.filter(s => s.rect && holds(s.range, width) && !s.box.includes('::') && s.path.split('/').slice(1).every(seg => /^\d+$/.test(seg)));
    for (const row of rows) {
      const indices = row.path.split('/').slice(1).map(Number);
      const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.width]; }, indices.slice(1));
      const model = [row.rect.inlineStart, row.rect.inlineSize].map(a => num(a.constant) + width * num(a.coefficient));
      for (const k of [0, 1]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${k ? 'width' : 'x'} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(slack);
      compared++;
    }
    // The row's items reach past its content box in the browser exactly where the analysis reports E_LAYOUT_TRACKS.
    const past = await page.evaluate(() => { const row = document.querySelector('.row'), r = row.getBoundingClientRect(), s = getComputedStyle(row); const end = r.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth); return Math.max(...[...row.children].map(c => c.getBoundingClientRect().right)) > end + 0.5; });
    expect(overflow.some(d => holds(d.range, width)), `E_LAYOUT_TRACKS at ${width}`).toBe(past);
  }
  expect(compared).toBeGreaterThan(0);
}

const blocks = '<div class="row"><div class="a"><div class="k"></div></div><div class="b"></div></div>';
const cases = [
  {name: 'px width above its content: shrinks to the content', css: '.row{display:flex;height:20px}.a{width:200px;height:20px}.k{width:50px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 350, 400, 500], expected: 'verified'},
  {name: 'px width above its content: stops at the content and overflows', css: '.row{display:flex;height:20px}.a{width:200px;height:20px}.k{width:150px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 349, 351, 400, 500], expected: 'violated'},
  {name: 'px width below its content: the width is the minimum', css: '.row{display:flex;height:20px}.a{width:200px;height:20px}.k{width:250px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 399, 401, 500], expected: 'violated'},
  {name: 'px width with padding and a max-width', css: '.row{display:flex;height:20px}.a{width:220px;max-width:180px;padding:0 10px;height:20px}.k{width:120px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 339, 341, 380, 500], expected: 'violated'},
  {name: 'px width over a nested flex row of fixed blocks', css: '.row{display:flex;height:20px}.a{width:200px;height:20px;display:flex;column-gap:4px}.k{flex:none;width:60px;height:10px}.b{flex:none;width:200px;height:20px}', html: '<div class="row"><div class="a"><div class="k"></div><div class="k"></div></div><div class="b"></div></div>', widths: [300, 323, 325, 400, 500], expected: 'violated'},
  {name: 'percentage width: min(share, content)', css: '.row{display:flex;height:20px}.a{width:40%;height:20px}.k{width:200px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 332, 334, 400, 499, 501, 600], expected: 'violated'},
  {name: 'two percentage widths with known content', css: '.row{display:flex;height:20px}.a,.b{width:70%;height:20px}.k{width:100px;height:10px}', html: '<div class="row"><div class="a"><div class="k"></div></div><div class="b"><div class="k"></div></div></div>', widths: [180, 199, 201, 300, 500], expected: 'violated'},
  {name: 'percentage widths with proportional padding and borders', css: '.row{display:flex;height:20px}.a{width:60%;padding:0 5px;border:1px solid #000;height:20px}.b{width:80%;padding:0 7px;border:1px solid #000;height:20px}.k{width:10px;height:10px}', html: '<div class="row"><div class="a"><div class="k"></div></div><div class="b"><div class="k"></div></div></div>', widths: [200, 300, 450, 700], expected: 'verified'},
  {name: 'percentage widths with margins and the same edges', css: '.row{display:flex;height:20px}.a,.b{width:70%;border:1px solid #000;margin:0 3px;height:20px}.k{width:10px;height:10px}', html: '<div class="row"><div class="a"><div class="k"></div></div><div class="b"><div class="k"></div></div></div>', widths: [200, 300, 450, 700], expected: 'verified'},
  {name: 'content-box percentage widths with padding (inner sizes are the shares)', css: '.row{display:flex;height:20px}.a{width:30%;padding:0 12px;box-sizing:content-box;height:20px}.b{width:90%;padding:0 4px;box-sizing:content-box;height:20px}.k{width:10px;height:10px}', html: '<div class="row"><div class="a"><div class="k"></div></div><div class="b"><div class="k"></div></div></div>', widths: [200, 300, 450, 700], expected: 'verified'},
  {name: 'px basis above a px width: shrinks to min(width, content)', css: '.row{display:flex;height:20px}.a{flex-basis:200px;width:150px;height:20px}.k{width:100px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [280, 300, 350, 400, 500], expected: 'violated'},
  {name: 'px basis above a px width below the content', css: '.row{display:flex;height:20px}.a{flex-basis:200px;width:120px;height:20px}.k{width:150px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 319, 321, 400, 500], expected: 'violated'},
  {name: 'px width above the basis: the minimum exceeds the base', css: '.row{display:flex;height:20px}.a{flex:0 0 100px;width:300px;height:20px}.k{width:150px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 349, 351, 500], expected: 'violated'},
  {name: 'px width above the basis, capped by max-width', css: '.row{display:flex;height:20px}.a{flex-basis:100px;width:300px;max-width:140px;height:20px}.k{width:120px;height:10px}.b{flex:none;width:200px;height:20px}', html: blocks, widths: [300, 319, 321, 400, 500], expected: 'violated'},
  {name: 'overflow: hidden with an auto width: max-content base, no minimum', css: '.row{display:flex;height:20px}.a{overflow:hidden;height:20px}.k{width:150px;height:10px}.b{flex:none;width:100px;height:20px}', html: blocks, widths: [200, 249, 251, 400], expected: 'violated'},
];
for (const c of cases) test(`${c.name}: rectangles and overflow match the browser`, async ({page}) => { await compare(page, c); });

// An admin dashboard's title row (text in the Roboto fixture, measured by the text model): a 110px nowrap label, then a
// flex row of nowrap badges, the brand and a long campaign name. Unfixed, the badges cannot shrink and push the row
// past the page at narrow widths (violated where the browser overflows); with min-width: 0, overflow: hidden and
// ellipsis on the badge row it fits everywhere (verified).
const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(new URL('roboto-variable.ttf', fonts)).toString('base64')})}`;
const titleHtml = '<main><div class="row"><label class="lab">Campaign</label><p class="names"><span class="brand">Brand: Sample</span><span class="camp">Campaign: Sample Advertising Holdings International Autumn Video Campaign</span></p></div></main>';
const titleCss = '.row{display:flex;padding:0 10px}.lab{width:110px;white-space:nowrap;font:400 14px/22px Roboto}.names{display:flex;margin-left:5px}.names span{white-space:nowrap;padding:0 5px;margin-left:5px;font:400 12px/22px Roboto}';
// (Firefox sets the 70-glyph campaign name 0.15px wider than the text model measures it, Chromium and WebKit within
// 1/64px: a text-measurement difference, not a flex one. The text rows allow 1/4px; the verdicts are compared exactly.)
const textSlack = 0.25;
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file: new URL('roboto-variable.ttf', fonts).pathname}}}); });
const titleBoxes = () => metrics.resolveBoxes({
  '.lab': {text: {font: {family: 'Roboto', size: 14, lineHeight: 22, weight: 400}, content: 'Campaign', lang: 'en'}, wrap: 'nowrap'},
  '.brand': {text: {font: {family: 'Roboto', size: 12, lineHeight: 22, weight: 400}, content: 'Brand: Sample', lang: 'en'}, wrap: 'nowrap'},
  '.camp': {text: {font: {family: 'Roboto', size: 12, lineHeight: 22, weight: 400}, content: 'Campaign: Sample Advertising Holdings International Autumn Video Campaign', lang: 'en'}, wrap: 'nowrap'}});

test('admin title row with a long nowrap name: overflows where the browser does (violated)', async ({page}) => {
  await compare(page, {html: titleHtml, css: titleCss, boxes: titleBoxes(), head: face, widths: [320, 480, 560, 620, 700, 1024], expected: 'violated', slack: textSlack});
});
test('admin title row fixed with min-width: 0 and ellipsis: verified, where the browser puts it', async ({page}) => {
  await compare(page, {html: titleHtml, css: titleCss + '.names{min-width:0;overflow:hidden}.names span{overflow:hidden;text-overflow:ellipsis}', boxes: titleBoxes(), head: face, widths: [320, 480, 620, 1024], expected: 'verified', slack: textSlack});
});
