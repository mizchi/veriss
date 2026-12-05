// Wrapping text whose lines end inside a kerning pair (Noto Sans JP kerns some kana pairs by up to +0.05em) or before
// a hanging space with kerning (Roboto T␠ −0.02em) (packages/veriss/test/text-break-kerning.test.mjs). Each string is
// laid out as plain text (its contract's profile) and with element edges inside it (span, link, an empty span, a span
// around the second character of the pair: the edge profile, breakLines edges, which the engine takes for a box with
// inline elements; a comment splitting the text into text nodes too). <wbr> inside a text box is Unknown in the engine (and drops the kerning around it: と<wbr>くみ is
// 48.64px, とくみ 48.17px). Around every width where the modeled line count steps, the model gives Chromium's count
// wherever it gives one, except within the rounding allowance below a step (a line exactly as wide as the box, the
// exact-fit rule), where it may give one more, never fewer. Firefox and WebKit are not claimed for wrapping text
// (textBrowserMismatch).
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';
import {scriptRuns} from '../packages/veriss/src/text.mjs';
import {applyBrowserBaseline} from './support/browser-baseline.mjs';
test.beforeEach(({}, testInfo) => applyBrowserBaseline(testInfo));

const fixture = name => new URL(`../packages/veriss/text-metrics/fixtures/${name}`, import.meta.url).pathname;
const fonts = {NotoJP: {file: fixture('japanese-variable.ttf')}, Roboto: {file: fixture('roboto-variable.ttf')}};
// pair: the kerned pair inside the text, wrapped in elements for the edge variants.
const cases = [
  {family: 'NotoJP', lang: 'ja', size: 16, text: '日日パン日日', pair: 'パン'},
  {family: 'NotoJP', lang: 'ja', size: 22, text: 'どカごてちご', pair: 'ごて'},
  {family: 'NotoJP', lang: 'ja', size: 16, text: '日本のパンとくみの話。ゴススとバン。', pair: 'くみ'},
  {family: 'NotoJP', lang: 'ja', size: 20, text: 'すてきなごてんでぜてっのハトがパトトー', pair: 'ぜて'},
  {family: 'NotoJP', lang: 'ja', size: 13, text: 'ぐみぎくでぐばかぶちダシゴス本日', pair: 'ばか'},
  {family: 'Roboto', lang: 'en', size: 16, text: 'T T T T', pair: 'T T'},
  {family: 'Roboto', lang: 'en', size: 16, text: 'Y T Y T', pair: 'Y T'},
];
// [html, style, edges]: plain text under every text-align (kerning toward a hanging space counts only for start), then
// the edge variants, a comment between text nodes among them.
const variants = (text, pair) => {
  const [a, b] = [[...pair][0], [...pair].slice(1).join('')];
  return [...['start', 'right', 'center', 'justify', 'end'].map(align => [text, `text-align:${align}`, false]),
    ...[text.replace(pair, `<span>${pair}</span>`), text.replace(pair, `<a href="#">${pair}</a>`), text.replace(pair, `<span></span>${pair}`), text.replace(pair, `${a}<span>${b}</span>`), text.replace(pair, `${a}<!---->${b}`)].map(h => [h, '', true])];
};

test('lines ending inside a kerning pair: Chromium\'s line count wherever the model gives one, with or without element edges', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'wrapping text is modeled as Chromium lays it out');
  const metrics = await loadTextMetrics({fonts});
  for (const [route, family] of [['**/roboto.ttf', 'Roboto'], ['**/noto.ttf', 'NotoJP']]) await page.route(route, r => r.fulfill({body: readFileSync(fonts[family].file), contentType: 'font/ttf'}));
  let compared = 0, exact = 0, unknown = 0;
  for (const {family, lang, size, text, pair} of cases) {
    const font = {family, size, lineHeight: 24, weight: 400};
    const plain = metrics.breakLines({font, text, lang}).profile, edges = metrics.breakLines({font, text, lang, edges: true}).profile;
    const lines = (profile, w) => profile.filter(s => s.atLeastInlineSize <= w).at(-1).lines;
    const widths = [...new Set([...plain, ...edges].slice(1).flatMap(s => [-16, -6, -2, 0, 2, 8, 16, 32].map(k => s.atLeastInlineSize + k / 64)))].filter(w => w >= 8);
    const htmls = variants(text, pair);
    const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>@font-face{font-family:Roboto;src:url(/roboto.ttf);font-display:block}@font-face{font-family:NotoJP;src:url(/noto.ttf);font-display:block}
      body{margin:0}p{margin:0 0 8px;font:400 ${size}px/24px ${family}}</style></head><body>${htmls.flatMap(h => widths.map(w => `<p style="width:${w}px;${h[1]}">${h[0]}</p>`)).join('')}</body></html>`;
    await page.route('http://kerning.test/', route => route.fulfill({contentType: 'text/html; charset=utf-8', body: html}));
    await page.goto('http://kerning.test/');
    await page.unroute('http://kerning.test/');
    await page.evaluate(() => Promise.all([...document.fonts].map(face => face.load())));
    const heights = await page.evaluate(() => [...document.querySelectorAll('p')].map(p => p.getBoundingClientRect().height / 24));
    htmls.forEach((h, j) => widths.forEach((w, i) => {
      const profile = h[2] ? edges : plain, modeled = lines(profile, w), browser = heights[j * widths.length + i];
      if (modeled === null) { unknown++; return; }
      compared++;
      const where = `${h[0]} ${h[1]} at ${size}px in ${w}px`;
      expect(modeled, where).toBeGreaterThanOrEqual(browser);
      // Within the rounding allowance below a step ((2k − 1)/64 for k script runs, after the ceiling) the browser may
      // already fit the next layout (exact fit).
      if (lines(profile, w + (2 * scriptRuns(text) + 1) / 64) === modeled) expect(modeled, where).toBe(browser);
      if (modeled === browser) exact++;
    }));
  }
  // Not vacuous: widths were decided and compared, and the kerned windows are Unknown.
  expect(compared).toBeGreaterThan(500);
  expect(unknown).toBeGreaterThan(0);
  expect(exact / compared, `${exact} of ${compared} widths exact`).toBeGreaterThan(0.8);
});
