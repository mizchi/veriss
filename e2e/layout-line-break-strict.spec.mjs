// line-break: strict against auto in each browser: text that strictLineBreakIssue (packages/veriss/src/text.mjs)
// accepts breaks at the same places under both, so the layout of auto holds for it; the text it rejects breaks
// elsewhere under strict in Chromium or WebKit (Firefox's auto is already strict), which is why it stays Unknown.
// Every break opportunity is a line break at width 0, so the line of each character shows all of them.
import {test, expect} from '@playwright/test';
import {strictLineBreakIssue} from '../packages/veriss/src/text.mjs';

const range = (a, b) => Array.from({length: b - a + 1}, (_, i) => String.fromCodePoint(a + i));
const ascii = range(0x21, 0x7e), punctuation = ascii.filter(c => !/[A-Za-z0-9]/.test(c));
const alphabet = [...ascii, ...range(0x3041, 0x3096), ...range(0x30A1, 0x30FA), ...'ーゝゞヽヾ々「『（［【〈《〔」』）］】〉》〕、。，．・：；！？〜…‥', ...'éÖÿÀ·אש日本漢字㐀鿿', ...'¥©®±×★☆／→※° '];
let seed = 20261205;
const random = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const pick = () => { const r = random(10); return r < 3 ? punctuation[random(punctuation.length)] : r < 5 ? ascii[random(ascii.length)] : r < 6 ? ' ' : alphabet[random(alphabet.length)]; };
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// A case: text, optionally with its middle in an inline element (segments as the engine collects them: the element's
// own text nodes joined by a space, and the inline element's text). '…' is left out (dynamic text in the engine).
function randomCases(count) {
  const cases = [];
  while (cases.length < count) {
    const n = 2 + random(10);
    let text = '';
    for (let i = 0; i < n; i++) text += pick();
    text = text.replaceAll('…', '').trim();
    if ([...text].length < 2) continue;
    const chars = [...text], cut = random(3) ? null : [1 + random(chars.length - 1), 1 + random(chars.length - 1)].sort((a, b) => a - b);
    const parts = cut && cut[0] < cut[1] ? [chars.slice(0, cut[0]).join(''), chars.slice(cut[0], cut[1]).join(''), chars.slice(cut[1]).join('')] : [text];
    cases.push({parts, segments: parts.length === 3 ? [`${parts[0]} ${parts[2]}`, parts[1]] : parts});
  }
  return cases;
}
const html = part => part.length === 3 ? `${esc(part[0])}<span>${esc(part[1])}</span>${esc(part[2])}` : esc(part[0]);

// The index (in the text) of each line break, for each case, under the given line-break.
async function breaks(page, lang, lineBreak, cases) {
  await page.setContent(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>body{margin:0}div{width:0;font:16px/20px sans-serif;line-break:${lineBreak}}</style></head><body>${cases.map(c => `<div>${html(c.parts)}</div>`).join('')}</body></html>`);
  return page.evaluate(() => [...document.querySelectorAll('div')].map(div => {
    const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT), range = document.createRange(), out = [];
    let index = 0, previous = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) for (let i = 0; i < node.length; i++, index++) {
      range.setStart(node, i); range.setEnd(node, i + 1);
      const rect = range.getClientRects()[0];
      if (!rect) continue;
      if (previous !== null && rect.top > previous + 5) out.push(index);
      previous = rect.top;
    }
    return out.join(',');
  }));
}

test('text strictLineBreakIssue accepts breaks at the same places under line-break: strict and auto', async ({page}) => {
  const cases = randomCases(30000), accepted = cases.filter(c => strictLineBreakIssue(c.segments) === null);
  // Not vacuous: thousands of strings, with inline elements, and with ASCII punctuation, kana and ideographs.
  expect(accepted.length).toBeGreaterThan(6000);
  expect(accepted.filter(c => c.parts.length === 3).length).toBeGreaterThan(150);
  for (const lang of ['ja', 'en']) {
    const auto = await breaks(page, lang, 'auto', accepted), strict = await breaks(page, lang, 'strict', accepted);
    const differ = accepted.filter((c, i) => auto[i] !== strict[i]).map(c => c.parts.join('|'));
    expect(differ, `lang ${lang}`).toEqual([]);
    // The strings do break (width 0): breaks were compared, not only single lines.
    expect(auto.filter(b => b !== '').length).toBeGreaterThan(accepted.length / 3);
  }
});

test('text strictLineBreakIssue rejects breaks elsewhere under line-break: strict in Chromium and WebKit', async ({page, browserName}) => {
  // ョ and ッ (small kana) and ー (U+30FC): no break before them under strict. Hello!world: WebKit breaks after ! only
  // under strict. 時間:〜18: WebKit's auto keeps 〜1 together after the ASCII : (its ASCII table), strict does not.
  // Each is rejected.
  const samples = {kana: 'ショップのカード', ascii: 'Hello!world e-mail 1/2', context: '時間:〜18'};
  for (const text of Object.values(samples)) expect(strictLineBreakIssue([text])).not.toBeNull();
  const cases = Object.values(samples).map(text => ({parts: [text]}));
  const expected = {chromium: {ja: ['kana'], en: ['kana']}, webkit: {ja: ['kana', 'ascii', 'context'], en: ['ascii', 'context']}, firefox: {ja: [], en: []}}[browserName];
  for (const lang of ['ja', 'en']) {
    const auto = await breaks(page, lang, 'auto', cases), strict = await breaks(page, lang, 'strict', cases);
    const differ = Object.keys(samples).filter((key, i) => auto[i] !== strict[i]);
    // Firefox breaks these the same under both (its auto is strict); Chromium and WebKit do not, so the text stays Unknown.
    expect(differ, `${browserName} lang ${lang}`).toEqual(expected[lang]);
  }
});
