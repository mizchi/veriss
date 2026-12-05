// Wrapping Japanese text whose lines end inside a kerning pair (Noto Sans JP kerns some kana pairs by up to +0.05em):
// Chromium picks a line's end from the paragraph's shaping, where the glyph before the break carries the kerning toward
// the next one, so the line has to fit with that kerning (packages/veriss/test/text-break-kerning.test.mjs). At every
// width where the modeled line count steps, and just past it, the model gives at least as many lines as Chromium (more
// only within the rounding allowance), never fewer. Firefox and WebKit are not claimed for wrapping text (their widths
// differ: textBrowserMismatch); they fit such a line by its own width.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';
import {applyBrowserBaseline} from './support/browser-baseline.mjs';
test.beforeEach(({}, testInfo) => applyBrowserBaseline(testInfo));

const file = new URL('../packages/veriss/text-metrics/fixtures/japanese-variable.ttf', import.meta.url).pathname;
const cases = [
  {size: 16, text: '日日パン日日'},
  {size: 22, text: 'どカごてちご'},
  {size: 16, text: '日本のパンとくみの話。ゴスペルとバン。'.replace(/[ペル]/g, 'ス')},
  {size: 20, text: 'すてきなごてんでぜてっのハトがパトカー'.replace(/カ/g, 'ト')},
  {size: 13, text: 'ぐみぎくでぐばかぶちダシゴス本日'},
];

test('lines ending inside a kerning pair: never fewer lines than Chromium sets', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'wrapping text is modeled as Chromium lays it out');
  const metrics = await loadTextMetrics({fonts: {NotoJP: {file}}});
  await page.route('**/noto.ttf', r => r.fulfill({body: readFileSync(file), contentType: 'font/ttf'}));
  let compared = 0, exact = 0;
  for (const {size, text} of cases) {
    const font = {family: 'NotoJP', size, lineHeight: 24, weight: 400};
    const {profile} = metrics.breakLines({font, text, lang: 'ja'});
    const lines = w => profile.filter(s => s.atLeastInlineSize <= w).at(-1).lines;
    const widths = profile.slice(1).flatMap(s => [0, 2, 8, 16, 32].map(k => s.atLeastInlineSize + k / 64)).filter(w => w >= 24);
    const html = `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>@font-face{font-family:NotoJP;src:url(/noto.ttf);font-display:block}
      body{margin:0}p{margin:0 0 8px;font:400 ${size}px/24px NotoJP}</style></head><body>${widths.map(w => `<p style="width:${w}px">${text}</p>`).join('')}</body></html>`;
    await page.route('http://kerning.test/', route => route.fulfill({contentType: 'text/html; charset=utf-8', body: html}));
    await page.goto('http://kerning.test/');
    await page.unroute('http://kerning.test/');
    await page.evaluate(() => Promise.all([...document.fonts].map(face => face.load())));
    const heights = await page.evaluate(() => [...document.querySelectorAll('p')].map(p => p.getBoundingClientRect().height));
    widths.forEach((w, i) => {
      const modeled = lines(w);
      if (modeled === null) return;
      expect(modeled, `${text} at ${size}px in ${w}px`).toBeGreaterThanOrEqual(heights[i] / 24);
      compared++;
      if (modeled === heights[i] / 24) exact++;
    });
  }
  expect(compared).toBeGreaterThan(50);
  expect(exact / compared, `${exact} of ${compared} widths exact`).toBeGreaterThan(0.6);
});
