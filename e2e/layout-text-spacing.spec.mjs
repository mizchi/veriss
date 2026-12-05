// E_A11Y_TEXT_SPACING (inline axis) on one-line text cut with an ellipsis, against the browsers: SC 1.4.12 loses text
// only where it fits at normal spacing and no longer fits with the overrides (letter-spacing .12em, word-spacing .16em,
// line-height 1.5, paragraph spacing 2em). Where the box already cuts it, W_LAYOUT_TRUNCATED alone reports the loss.
// Truth is the browser's scrollWidth > clientWidth before and after injecting the 1.4.12 stylesheet.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(new URL('roboto-variable.ttf', fonts)).toString('base64')})}`;
const spacing = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}';
const reset = '*{box-sizing:border-box;margin:0;padding:0}html,body{margin:0}';
const ellipsis = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:"Roboto";font-weight:400;';
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);

let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {Roboto: {file: new URL('roboto-variable.ttf', fonts).pathname}}}); });

async function compare(page, {html, css, boxes, widths, selector}) {
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'Case', css: reset + css, viewport: {min: 320, max: 1280, height: {min: 600, max: 900}}, accessibility: true, boxes: metrics.resolveBoxes(boxes)});
  expect(report.diagnostics.some(d => d.severity === 'unknown'), JSON.stringify(report.diagnostics)).toBe(false);
  const spaced = report.diagnostics.filter(d => d.code === 'E_A11Y_TEXT_SPACING' && d.axis === 'inline');
  const truncated = (report.layoutWarnings ?? []).filter(w => w.code === 'W_LAYOUT_TRUNCATED');
  const seen = new Set();
  for (const width of widths) {
    await page.setViewportSize({width, height: 800});
    await page.setContent(`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${face}${reset}${css}</style></head><body>${html}</body></html>`);
    await page.evaluate(() => document.fonts.ready);
    const cut = () => page.evaluate(s => { const n = document.querySelector(s); return n.scrollWidth > n.clientWidth; }, selector);
    const normal = await cut();
    await page.addStyleTag({content: spacing});
    const withSpacing = await cut();
    seen.add(normal ? 'cut' : withSpacing ? 'window' : 'fits');
    expect(truncated.some(w => holds(w.range, width)), `${selector} at ${width}: W_LAYOUT_TRUNCATED vs browser cut at normal spacing ${normal}`).toBe(normal);
    expect(spaced.some(d => holds(d.range, width)), `${selector} at ${width}: E_A11Y_TEXT_SPACING vs browser fits normal ${!normal}, cut spaced ${withSpacing}`).toBe(!normal && withSpacing);
  }
  return seen;
}

test('a fluid ellipsis line: text-spacing is reported only in the window where 1.4.12 newly cuts it', async ({page}) => {
  const content = 'Sample Advertising Holdings International Digital Media Division Tokyo';
  const font = {family: 'Roboto', size: 16, lineHeight: 24, weight: 400};
  const normal = metrics.resolveBoxes({'.t': {text: {font, content, lang: 'en'}, wrap: 'nowrap'}})['.t'].minInlineSize;
  const needed = normal + 0.12 * 16 * [...content].length + 0.16 * 16 * (content.match(/ /g) ?? []).length;
  // Each side of both thresholds, 6px clear of them (sub-pixel differences between the model and each browser).
  const widths = [320, Math.round(normal) - 6, Math.round(normal) + 6, Math.round((normal + needed) / 2), Math.round(needed) - 6, Math.round(needed) + 6, 1280];
  const seen = await compare(page, {
    html: `<main class="page"><p class="t">${content}</p></main>`,
    css: `.page{display:grid;grid-template-columns:minmax(0,1fr);background:#fff;color:#000}.t{${ellipsis}font-size:16px;line-height:24px}`,
    boxes: {'.t': {text: {font, content, lang: 'en'}, wrap: 'nowrap'}}, widths, selector: '.t'});
  expect([...seen].sort()).toEqual(['cut', 'fits', 'window']);
});

test('a fixed 258px account name (an admin dashboard): already truncated text is not a text-spacing error; a name in the window is', async ({page}) => {
  const font = {family: 'Roboto', size: 12, lineHeight: 28, weight: 400};
  // At 12px in 258px: the long name is cut at normal spacing; the medium one fits normally but not spaced; the short one always fits.
  const seen = new Set();
  for (const content of ['Sample Advertising Holdings International Digital Media Division Tokyo', 'Sample Advertising Holdings Intl Tokyo', 'Sample Holdings']) {
    for (const state of await compare(page, {
      html: `<main class="page"><div class="acct">${content}</div></main>`,
      css: `.page{display:grid;grid-template-columns:258px;background:#fff;color:#000}.acct{${ellipsis}font-size:12px;line-height:28px;block-size:28px}`,
      boxes: {'.acct': {text: {font, content, lang: 'en'}, wrap: 'nowrap'}}, widths: [320, 1280], selector: '.acct'})) seen.add(state);
  }
  expect([...seen].sort()).toEqual(['cut', 'fits', 'window']);
});
