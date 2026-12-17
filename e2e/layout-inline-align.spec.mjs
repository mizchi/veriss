// One inline-level box alone in a block (checklist I22), placed on its line by text-align center, right or end, and an
// inline-block whose only child is a block of text: every rectangle the analysis decides is the browser's, in
// Chromium, Firefox and WebKit (packages/veriss/test/lone-inline-level-align.test.mjs).
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(new URL('roboto-variable.ttf', fonts)).toString('base64')})}`;
const reset = '*{box-sizing:border-box;margin:0;padding:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}';
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);
// WebKit rounds positions to 1/64px (LayoutUnit); text the model measures may be up to 1/4px wider in Firefox.
const textSlack = 0.25;
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file: new URL('roboto-variable.ttf', fonts).pathname}}}); });
const font = (size, lineHeight) => ({family: 'Roboto', size, lineHeight, weight: 400});

async function compare(page, {html, css, widths, boxes, expected, slack = textSlack}) {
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
      for (const k of [0, 1, 2, 3]) expect(Math.abs(model[k] - browser[k]), `${row.box} ${['x', 'y', 'width', 'height'][k]} at ${width}: model ${model[k]}, browser ${browser[k]}`).toBeLessThanOrEqual(slack);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(0);
}

const save = {text: {font: font(14, 20), content: 'Save'}, wrap: 'one-line'};
const button = '.p{font-size:16px;line-height:24px}.c{font-size:14px;line-height:20px;padding:6px 12px;border:1px solid #000}';
const lone = inner => `<div class="p">${inner}</div><div class="n" style="height:10px"></div>`;
const cases = [
  ...['right', 'end', 'center'].map(align => ({name: `inline-block, text-align ${align}`, css: `${button}.p{text-align:${align}}.c{display:inline-block}`, html: lone('<div class="c">Save</div>'), boxes: {'.c': save}, expected: 'verified'})),
  {name: 'inline-flex with a text item, text-align right', css: `${button}.p{text-align:right}.c{display:inline-flex;align-items:center;height:34px;padding:0 12px}.t{display:block}`, html: lone('<div class="c"><span class="t">Save</span></div>'), boxes: {'.t': save}, expected: 'verified'},
  {name: 'a px-wide box wider than the line is start-aligned', css: `${button}.p{text-align:right}.c{display:inline-block;width:400px}`, html: lone('<div class="c">Save</div>'), boxes: {'.c': save}, expected: 'violated'},
  {name: 'a px-wide box, centred', css: `${button}.p{text-align:center}.c{display:inline-block;width:300px}`, html: lone('<div class="c">Save</div>'), boxes: {'.c': save}, expected: 'verified'},
  {name: 'inline-block around a block of text, text-align right', css: `${button}.p{text-align:right}.c{display:inline-block}.t{display:block}`, html: lone('<div class="c"><p class="t">Save</p></div>'), boxes: {'.t': save}, expected: 'verified'},
  {name: 'inline-block around a clipped block of text', css: `${button}.c{display:inline-block}.t{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}`, html: lone('<div class="c"><p class="t">Save</p></div>'), boxes: {'.t': {...save, wrap: 'nowrap'}}, expected: 'verified'},
  {name: 'inline-block around two lines of text', css: `${button}.c{display:inline-block;width:60px}.t{display:block}`, html: lone('<div class="c"><p class="t">Save it</p></div>'), boxes: {'.t': {text: {font: font(14, 20), content: 'Save it'}, wrap: 'normal'}}, expected: 'verified'},
  // The strut in the text's own font and line-height (no padding): the line is the box's height.
  // (Firefox sets this 32-glyph name 0.26px wider than the text model: the right-aligned box starts that much earlier.)
  {name: 'strut in the text font, line-height 2.8, text-align right', slack: 0.5, css: '.p{font-size:14px;line-height:2.8;text-align:right}.c{display:inline-block}', html: lone('<div class="c"><p class="t">Sample Advertising | Taro Yamada</p></div>'), boxes: {'.t': {text: {font: font(14, 39.2), content: 'Sample Advertising | Taro Yamada'}, wrap: 'normal'}}, expected: 'verified'},
];
// An icon button with no text (inline-flex, its only item an svg or img of a px height): its baseline is the item's
// bottom edge, and the strut comes from the text below, measured in the same family (lone-inline-level-replaced.test.mjs).
const icon = '.p{font-size:16px;line-height:24px}.i{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;padding:0;border:0;background:#eee;color:#000;font-family:Roboto;font-size:16px;line-height:24px}svg,img{display:block}.t{font-size:16px;line-height:24px}';
const iconHtml = (item = '<svg width="20" height="20" aria-hidden="true"></svg>') => `${lone(`<button class="i" type="button" aria-label="Close">${item}</button>`)}<p class="t">Close</p>`;
const closeText = {'.t': {text: {font: font(16, 24), content: 'Close'}, wrap: 'one-line'}};
cases.push(
  {name: 'an icon button (svg), 44px', css: icon, html: iconHtml(), boxes: closeText, expected: 'verified'},
  ...['right', 'center'].map(align => ({name: `an icon button (svg), text-align ${align}`, css: `${icon}.p{text-align:${align}}`, html: iconHtml(), boxes: closeText, expected: 'verified'})),
  {name: 'an icon button (svg) of auto height with padding', css: `${icon}.i{height:auto;padding:12px}`, html: iconHtml(), boxes: closeText, expected: 'verified'},
  {name: 'an icon button (svg) at the start, a parent font of another size', css: `${icon}.p{font-size:20px;line-height:28px}.i{align-items:flex-start;padding:4px 0}`, html: iconHtml(), boxes: closeText, expected: 'verified'},
  {name: 'an icon button (img), 44px', css: icon, html: iconHtml('<img width="20" height="20" alt="" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22/%3E">'), boxes: closeText, expected: 'verified'},
);
// One inline-level box between block-level siblings (#166): an anonymous block box holds it alone on its line
// (packages/veriss/test/inline-level-between-blocks.test.mjs).
const between = inner => `<div class="p"><p class="h">Title</p>${inner}<p class="n2">Note</p></div><div class="n" style="height:10px"></div>`;
const blocks = '.h,.n2{display:block;font-size:16px;line-height:24px}';
const titled = {'.h': {text: {font: font(16, 24), content: 'Title'}, wrap: 'one-line'}, '.n2': {text: {font: font(16, 24), content: 'Note'}, wrap: 'one-line'}};
cases.push(
  {name: 'an inline-block between two blocks', css: `${button}${blocks}.c{display:inline-block}`, html: between('<div class="c">Save</div>'), boxes: {'.c': save, ...titled}, expected: 'verified'},
  {name: 'an inline-block between two blocks, text-align right', css: `${button}${blocks}.p{text-align:right}.c{display:inline-block}`, html: between('<div class="c">Save</div>'), boxes: {'.c': save, ...titled}, expected: 'verified'},
  {name: 'an inline-block between two blocks with margins', css: `${button}${blocks}.h{margin-bottom:10px}.n2{margin-top:6px}.c{display:inline-block}`, html: between('<div class="c">Save</div>'), boxes: {'.c': save, ...titled}, expected: 'verified'},
  // Block flow ignores order: the box stays between its DOM neighbours.
  {name: 'an inline-block with order: -1 between two blocks', css: `${button}${blocks}.c{display:inline-block;order:-1}`, html: between('<div class="c">Save</div>'), boxes: {'.c': save, ...titled}, expected: 'verified'},
  // An open details renders its summary first, here written after the inline-block.
  {name: 'an inline-block before the summary of an open details', css: `${button}${blocks}summary{list-style:none}.c{display:inline-block}`, html: '<details class="p" open><div class="c">Save</div><summary class="h">Title</summary><p class="n2">Note</p></details><div class="n" style="height:10px"></div>', boxes: {'.c': save, ...titled}, expected: 'verified'},
);
for (const c of cases) test(`${c.name}: rectangles match the browser`, async ({page}) => { await compare(page, {...c, widths: [320, 360, 500, 800]}); });

// An admin dashboard's header: a logo, and a flex row of menu items on the right; the first item is the account name,
// an inline-block around a paragraph, right-aligned in its list item. A long name wraps to a second line, taller than
// the 81px header (violated, and the browser's rectangles); kept on one line of at most 220px with an ellipsis it fits
// (verified; below about 740px the menu no longer fits beside the logo's 300px).
const headerHtml = '<header class="header"><h1 class="logo">Campaign Manager</h1><ul class="menu">'
  + '<li class="account"><div class="box"><p class="acct">Sample Advertising Holdings International | Taro Yamada</p></div></li>'
  + '<li class="info"><div class="box"><p class="ln">Notice</p></div></li><li class="item"><a class="lg" href="/gallery">Gallery</a></li><li class="item"><a class="lh" href="/help">Help</a></li></ul></header>';
const headerCss = 'body{font-size:14px;line-height:1.4}ul{list-style:none}.header{display:flex;justify-content:space-between;min-width:600px;height:81px;padding:20px;line-height:2.8;border-bottom:1px solid #ddd}'
  + '.logo{font-size:15px;font-weight:400;line-height:40px;min-width:300px;height:40px;white-space:nowrap}.menu{display:flex;justify-content:flex-end;min-width:280px;text-align:right}.menu>li{margin:0 0 0 22px}.menu>li:first-child{margin:0}'
  + '.menu>li>.box{display:inline-block}.item{display:flex}.menu a{color:#555;text-decoration:none;white-space:nowrap}';
const headerFix = '.acct{max-width:220px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}';
const headerBoxes = wrap => {
  const t = (content, size, lh, w) => ({text: {font: font(size, lh), content, lang: 'en'}, wrap: w});
  return {'.logo': t('Campaign Manager', 15, 40, 'nowrap'), '.acct': t('Sample Advertising Holdings International | Taro Yamada', 14, 39.2, wrap),
    '.ln': t('Notice', 14, 39.2, 'normal'), '.lg': t('Gallery', 14, 39.2, 'nowrap'), '.lh': t('Help', 14, 39.2, 'nowrap')};
};
// (From 660px: at 655.625-655.65625px the account name's line count is Unknown, within the unit either side of a line
// that starts off the layout-unit grid.)
// (Firefox and WebKit set the 55-glyph account name up to 0.27px wider than the text model, as the strut case above.)
test('admin dashboard header: a long account name wraps past the header (violated)', async ({page, browserName}) => {
  await compare(page, {html: headerHtml, css: headerCss, boxes: headerBoxes('normal'), widths: [660, 800, 1024, 1280], expected: 'violated', ...(browserName !== 'chromium' ? {slack: 0.5} : {})});
});
test('admin dashboard header fixed with nowrap and an ellipsis: verified', async ({page}) => {
  await compare(page, {html: headerHtml, css: headerCss + headerFix, boxes: headerBoxes('nowrap'), widths: [760, 800, 1024, 1280], expected: 'verified'});
});

for (const {name, content, html, inline, wrap, widths} of [
  {name: 'a link with nested phrasing text', content: 'Read the quick guide now.',
    html: 'Read the <a class="piece" href="#guide">quick <span>guide</span></a> now.', inline: {'.piece': 'quick guide'}, wrap: 'nowrap', widths: [240, 320]},
  // A line made only of inline elements, one nesting another (#166: a repository name, owner / repo).
  {name: 'links only, one with a nested span', content: 'mizchi / vrt',
    html: '<a href="#o">mizchi</a> <span>/</span> <a class="piece" href="#r"><span>vrt</span></a>', inline: {'.piece': 'vrt'}, wrap: 'nowrap', widths: [240, 320]},
  // (The bounds are the outer link's: an element nested in an inline element has none.)
  {name: 'links only, a bold one with a nested strong', content: 'mizchi / vrt',
    html: '<a href="#o">mizchi</a> <span>/</span> <a class="piece" href="#r" style="font-weight:700"><strong style="font-weight:700">vrt</strong></a>', inline: {'.piece': {text: 'vrt', weight: 700}}, wrap: 'nowrap', widths: [240, 320]},
  {name: 'one link with only a nested strong, sized by the paragraph', content: 'Read the guide',
    html: '<a class="piece" href="#g" style="font-weight:700"><strong style="font-weight:700">Read the guide</strong></a>', inline: {'.piece': {text: 'Read the guide', weight: 700}}, wrap: 'nowrap', widths: [240, 320]},
  {name: 'one link with a nested span, sized by the paragraph', content: 'Read the guide',
    html: '<a class="piece" href="#g">Read the <span>guide</span></a>', inline: {'.piece': 'Read the guide'}, wrap: 'nowrap', widths: [240, 320]},
  {name: 'an empty inline-block icon inside a line of text', content: 'Read the guide.',
    html: 'Read <span class="piece icon"></span>the guide.', inline: {'.piece': {atomic: [12, 10], at: 5}}, wrap: 'nowrap', widths: [150, 240]},
  {name: 'an empty inline-block icon inside wrapping text', content: 'Read the guide now.',
    html: 'Read <span class="piece icon"></span>the guide now.', inline: {'.piece': {atomic: [12, 10], at: 5}}, wrap: 'normal', widths: [85, 130, 240]},
]) test(`inline content, ${name}: text block and bounds agree with the browser`, async ({page}) => {
  const css = `.p{width:100%;line-height:24px;font-size:16px;white-space:${wrap}}.icon{display:inline-block;width:12px;height:10px;background:#333}.after{height:5px}`;
  const body = `<p class="p">${html}</p><div class="after"></div>`;
  const boxes = {'.p': {text: {font: font(16, 24), content, inline}, wrap}};
  const lineHeights = [];
  for (const width of widths) {
    await compare(page, {html: body, css, widths: [width], boxes, expected: 'verified'});
    const r = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, metrics.resolveOptions({
      name: 'Case', css: reset + css, viewport: {min: width, max: width, height: {min: 600, max: 600}},
      scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes,
    }));
    const actual = await page.locator('.piece').evaluate(node => {
      const r = node.getBoundingClientRect();
      return {left: r.left, right: r.right, top: r.top, bottom: r.bottom, lineHeight: node.closest('p').getBoundingClientRect().height};
    });
    lineHeights.push(actual.lineHeight);
    const piece = r.inlineBounds.find(row => row.box.startsWith('.piece'));
    expect(piece).toBeDefined();
    const v = a => num(a.constant) + num(a.coefficient) * width;
    expect(v(piece.outer.inlineStart)).toBeLessThanOrEqual(actual.left + textSlack);
    expect(v(piece.outer.inlineStart) + v(piece.outer.inlineSize)).toBeGreaterThanOrEqual(actual.right - textSlack);
    expect(v(piece.outer.blockStart)).toBeLessThanOrEqual(actual.top + textSlack);
    expect(v(piece.outer.blockStart) + v(piece.outer.blockSize)).toBeGreaterThanOrEqual(actual.bottom - textSlack);
  }
  if (wrap === 'normal') expect(lineHeights[0]).toBeGreaterThan(lineHeights.at(-1));
});

test('an inline-block interrupts kerning between the letters around it', async ({page}) => {
  const css = '.p{width:32px;line-height:24px;font-size:16px;white-space:nowrap}.icon{display:inline-block;width:12px;height:10px}';
  const html = '<p class="p">A<span class="icon"></span>V</p>';
  const boxes = {'.p': {text: {font: font(16, 24), content: 'AV', inline: {'.icon': {atomic: [12, 10], at: 1}}}, wrap: 'nowrap'}};
  await compare(page, {html, css, widths: [240], boxes, expected: 'violated'});
  const overflow = await page.locator('.p').evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node.lastChild);
    return range.getBoundingClientRect().right - node.getBoundingClientRect().right;
  });
  expect(overflow).toBeGreaterThan(0.25);
});
