// Wrapping text near the widths where its line count steps (packages/veriss/test/text-exact-fit.test.mjs, text.mjs
// exactFit): every count the line profile states is Chromium's at each width in 1/64px steps around every step. At a
// whole px size in a font's default instance the exact fit rule decides every width, except the unit under a line
// exactly on the 1/64px grid in a font of 1000 units per em (Linux and macOS differ there); at a fractional size the
// widths between a line's lower bound and its bound stay Unknown. Text is modeled as Chromium lays it out (Firefox and
// WebKit are Unknown for wrapping text), so this runs in Chromium only.
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const fixture = name => new URL(`../packages/veriss/text-metrics/fixtures/${name}`, import.meta.url).pathname;
const fonts = {Roboto: {file: fixture('roboto-variable.ttf')}, NotoJP: {file: fixture('japanese-variable.ttf')}};
const cases = [
  // Kana and kanji at exactly 1em each: lines exactly as wide as the box (found in review: 4 lines claimed at 80px).
  {family: 'NotoJP', lang: 'ja', text: 'ショップのカードをちょっと本て'},
  {family: 'NotoJP', lang: 'ja', text: 'ちょちょちょちょちょちょ、ちょちょちょ。ちょちょ'},
  // Many script runs (found in review: 6 lines claimed at 80px, 5 in every browser), lines ending inside kerning pairs
  // (パ|ン, く|み: Chromium fits such a line with the kerning toward the next glyph), and ー kerning across the hiragana
  // and katakana runs.
  {family: 'NotoJP', lang: 'ja', text: '日本語のテキスト幅検査。折り返しを確認します。', window: 3},
  {family: 'NotoJP', lang: 'ja', text: '日日パン日日くみ日すてパトごて日', window: 0},
  {family: 'NotoJP', lang: 'ja', text: 'へっーハトアーてらネ々パト京ばダシコパト前ぐみ', window: 0},
  {family: 'Roboto', lang: 'en', text: 'Static checks find layout breaks before the page ships'},
  {family: 'Roboto', lang: 'en', text: 'Hello world, office AV To WMW'},
  // Lines starting off the layout-unit grid (found in review: Type wo at 16px, layout Ta AV at 15px, WAVE … at 17px), and
  // ligatures and punctuation (window 0: only the counts are compared).
  {family: 'Roboto', lang: 'en', text: 'wo Vo Type wo', window: 0},
  {family: 'Roboto', lang: 'en', text: 'layout Ta AV', window: 0},
  {family: 'Roboto', lang: 'en', text: 'WAVE T ry Y. lazy Vo We', window: 0},
  {family: 'Roboto', lang: 'en', text: 'office red id fly ffi Tea "Yo" AT&T (Tw) 10% well-known', window: 0},
];

test('the line count is Chromium\'s wherever the profile states one, near every step', async ({page, browserName}) => {
  test.skip(browserName !== 'chromium', 'wrapping text is modeled as Chromium lays it out');
  const metrics = await loadTextMetrics({fonts});
  for (const [route, family] of [['**/roboto.ttf', 'Roboto'], ['**/noto.ttf', 'NotoJP']]) await page.route(route, r => r.fulfill({body: readFileSync(fonts[family].file), contentType: 'font/ttf'}));
  let compared = 0, belowBound = 0;
  // 16.3px: a fractional size, where Chromium sets glyphs up to 0.15% narrower than the shaping (text.mjs lowerBound).
  for (const size of [13, 15, 16, 16.3, 17, 22]) for (const ls of [0, 1.6]) for (const {family, lang, text, window = 1} of cases) {
    const font = {family, size, lineHeight: 24, weight: 400, ...(ls ? {letterSpacing: ls} : {})};
    const {profile, minContent} = metrics.breakLines({font, text, lang});
    const bound = metrics.measureText({font, text, lang}).bound;
    const at = w => profile.filter(e => e.atLeastInlineSize <= w).at(-1);
    const widths = [...new Set(profile.slice(1).flatMap(e => Array.from({length: 33}, (_, d) => Math.round(e.atLeastInlineSize * 64) + d - 24)))].filter(u => u > 0).sort((a, b) => a - b).map(u => u / 64);
    const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>@font-face{font-family:Roboto;src:url(/roboto.ttf);font-display:block}@font-face{font-family:NotoJP;src:url(/noto.ttf);font-display:block}
      body{margin:0}p{margin:0;font:400 ${size}px/24px ${family};letter-spacing:${ls}px}</style></head><body>${widths.map(w => `<p style="width:${w}px">${text}</p>`).join('')}</body></html>`;
    await page.route('http://exact-fit.test/', route => route.fulfill({contentType: 'text/html; charset=utf-8', body: html}));
    await page.goto('http://exact-fit.test/');
    await page.unroute('http://exact-fit.test/');
    await page.evaluate(() => Promise.all([...document.fonts].map(face => face.load())));
    const counts = await page.evaluate(() => [...document.querySelectorAll('p')].map(p => p.getBoundingClientRect().height / 24));
    const unknown = [];
    widths.forEach((w, i) => {
      const entry = at(w);
      if (entry.lines === null) { unknown.push(w); return; }
      // (Window 0, kerning: Chromium may fit a line ending inside a kerned pair a unit under the rule, never more than
      // the model's count; Linux: 日く before み at 15px fits 30.578125px in this text, from 30.59375px alone.)
      if (!window && at(w + 1 / 64).lines !== entry.lines) expect(counts[i], `${size}px ls ${ls} ${text} at ${w}px`).toBeLessThanOrEqual(entry.lines);
      else expect(counts[i], `${size}px ls ${ls} ${text} at ${w}px`).toBe(entry.lines);
      compared++;
      if (entry.lines === 1 && w < bound) belowBound++;
    });
    const label = `${size}px ls ${ls} ${family} ${text}: Unknown at ${unknown.join(', ')}`;
    // At a whole size: at most the one unit under each step (a line exactly on the grid), three units where kerning
    // or a glyph's advance moves a line's start off the grid (a unit either side, in any font; Roboto's advances are
    // multiples of 1/128px at 16px, so a line may start half a unit off). (Lines starting inside a kerning pair, or at ー, may drop their end
    // kerning: their windows reach the kerning's width, window 0.)
    // (Letter-spacing off the grid in a font of 1000 units per em moves line starts off it too, and the runs snap on
    // their own; a line surely fits only from the sum of its glyphs each rounded up, which grows with the line: up to
    // twelve units here.)
    // (Up to the min-content width the count is Unknown wherever it changes there: a box sized to min-content is up to
    // the rounding allowance narrower in Chromium.)
    const units = !window ? 0 : ls && family === 'NotoJP' ? Math.max(window, 12) : family === 'Roboto' ? Math.max(window, 3) : window;
    if (Number.isInteger(size) && units) for (const w of unknown) if (w > minContent) expect(at(w + units / 64).lines, label).not.toBeNull();
  }
  // Not vacuous: widths with a count were compared, and one line was decided below the whole text's bound, where the
  // bound alone gave two or more.
  expect(compared).toBeGreaterThan(1000);
  expect(belowBound).toBeGreaterThan(0);
});
