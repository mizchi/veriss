// text-autospace against the browsers. The initial value is no-autospace in Chromium, Firefox and WebKit; normal inserts
// 1/8 em between an ideograph and a letter or digit (Firefox and WebKit also read ideograph-alpha and ideograph-numeric,
// which Chromium drops). The insertion is not modeled: autospaceIssue (packages/veriss/src/text.mjs) accepts text only
// where it changes nothing. Measured here: every BMP and plane-1 code point next to 日, あ, a and 1, under ja and (BMP)
// zh (each pair the browser spaces is one autospaceIssue rejects), the Chinese languages, invisible characters between
// an ideograph and a letter, random strings it accepts (as wide under every value as under no-autospace, also split
// by inline elements), and the layout of a page with text-autospace: normal on body (laid out where its text is
// accepted, as wide as in the browser; Unknown where the text is spaced).
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {autospaceIssue} from '../packages/veriss/src/text.mjs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';

const values = ['normal', 'ideograph-alpha', 'ideograph-numeric', 'ideograph-alpha ideograph-numeric', 'auto', 'ideograph-alpha insert', 'insert'];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

test('the initial value is no-autospace and normal spaces an ideograph from a letter or digit by 1/8 em', async ({page, browserName}) => {
  await page.setContent('<!doctype html><html lang="ja"><meta charset="utf-8"><style>span{font:16px sans-serif;white-space:nowrap}</style><body><div><span id="a">日本語ABC日本123</span></div><div><span id="b" style="text-autospace:normal">日本語ABC日本123</span></div><div><span id="c" style="text-autospace:normal">日本<b>ABC</b></span></div><div><span id="d">日本<b>ABC</b></span></div></body>');
  const r = await page.evaluate(() => ({initial: getComputedStyle(document.body).textAutospace, widths: ['a', 'b', 'c', 'd'].map(id => document.getElementById(id).getBoundingClientRect().width)}));
  expect(r.initial).toBe('no-autospace');
  // Three boundaries (語A, C日, 本1): 3 × 2px at 16px.
  expect(r.widths[1] - r.widths[0]).toBeCloseTo(6, 1);
  // Across an inline element too in Chromium and Firefox (not in WebKit): the pieces of a text are not checked apart.
  expect(r.widths[2] - r.widths[3]).toBeCloseTo(browserName === 'webkit' ? 0 : 2, 1);
  expect(autospaceIssue(['日本', 'ABC'])).not.toBeNull();
});

// Each pair of a code point and 日, あ, a or 1 that normal spaces is one autospaceIssue rejects: the BMP under ja, plane 1
// under ja (Tangut, Khitan and Nushu are ideographs in Chromium; the kana of plane 1 letters in Firefox and WebKit), and
// the BMP under zh (where Chromium spaces Po punctuation from ideographs).
for (const [from, to, lang, least] of [[0x20, 0x10000, 'ja', 150_000], [0x10000, 0x20000, 'ja', 20_000], [0x20, 0x10000, 'zh', 150_000]]) {
  test(`every pair of a code point in U+${from.toString(16).toUpperCase()}–U+${(to - 1).toString(16).toUpperCase()} and 日, あ, a or 1 that normal spaces under lang ${lang} is rejected by autospaceIssue`, async ({page}) => {
    test.setTimeout(900_000);
    await page.setContent(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>div{font:16px sans-serif;white-space:pre}span{display:inline-block}.n{text-autospace:normal}</style><body><div id="a"></div><div id="b" class="n"></div></body>`);
    const partners = ['日', 'あ', 'a', '1'];
    let spaced = 0;
    const missed = [];
    for (let start = from; start < to; start += 2048) {
      const cps = [];
      for (let c = start; c < Math.min(start + 2048, to); c++) if ((c < 0xD800 || c > 0xDFFF) && c !== 0x0A && c !== 0x0D && !/\p{Cn}/u.test(String.fromCodePoint(c))) cps.push(c);
      const pairs = cps.flatMap(c => partners.flatMap(q => [q + String.fromCodePoint(c), String.fromCodePoint(c) + q]));
      const wider = await page.evaluate(pairs => {
        const make = host => { host.textContent = ''; const f = document.createDocumentFragment(); const spans = pairs.map(t => { const s = document.createElement('span'); s.textContent = t; f.append(s); return s; }); host.append(f); return spans; };
        const a = make(document.getElementById('a')), b = make(document.getElementById('b'));
        // (Spaced: 1/8 em, 2px here; a span later in the line may differ by a LayoutUnit, 1/64 px, from where it sits.)
        return pairs.map((_, i) => b[i].getBoundingClientRect().width - a[i].getBoundingClientRect().width > 0.5);
      }, pairs);
      pairs.forEach((pair, i) => { if (!wider[i]) return; spaced++; if (autospaceIssue([pair], {lang}) === null) missed.push(pair); });
    }
    // Not vacuous: thousands of characters are spaced (ideographs, kana, letters of every script).
    expect(spaced).toBeGreaterThan(least);
    expect(missed).toEqual([]);
  });
}

test('Chromium spaces Po punctuation from an ideograph under the Chinese languages of the block only', async ({page, browserName}) => {
  const langs = ['zh', 'zh-Hant', 'yue', 'cmn', 'nan', 'ja', 'ko', 'en', 'zh_CN', 'chi', null];
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>div{font:16px sans-serif;white-space:pre}span{display:inline-block}</style><body>${langs.map(l => ['no-autospace', 'normal'].map(v => `<div${l ? ` lang="${l}"` : ''}><span style="text-autospace:${v}">日本!</span></div>`).join('')).join('')}${['no-autospace', 'normal'].map(v => `<div><span style="text-autospace:${v}"><b lang="zh" style="font-weight:normal">日本!</b></span></div>`).join('')}</body>`);
  const w = await page.evaluate(() => [...document.querySelectorAll('span')].map(s => s.getBoundingClientRect().width));
  const spaced = langs.filter((l, i) => w[2 * i + 1] - w[2 * i] > 0.5);
  expect(spaced).toEqual(browserName === 'chromium' ? ['zh', 'zh-Hant', 'yue', 'cmn', 'nan'] : []);
  // An inline element's own lang does not count (the block's does: an inline-block's own); autospaceIssue checks the block's.
  expect(w.at(-1) - w.at(-2)).toBeCloseTo(0, 1);
  for (const l of langs) expect(autospaceIssue(['日本!'], {lang: l ?? ''}) !== null, String(l)).toBe(['zh', 'zh-Hant', 'yue', 'cmn', 'nan'].includes(l));
});

test('the content-language pragma sets the language Chromium spaces punctuation under, where <html> has no lang', async ({browser, browserName}) => {
  // A fresh context per page: a pragma seen once stays with a Document that setContent reuses.
  const meta = c => `<meta http-equiv="content-language" content="${c}">`;
  const cases = [['', meta('zh')], ['', meta('zh-CN')], ['', meta('ja') + meta('zh')], ['', meta('zh') + meta('ja')], ['lang="ja"', meta('zh')], ['lang=""', meta('zh')], ['', ''], ['', meta('ja')]];
  const spaced = [];
  for (const [attr, head] of cases) {
    const w = {};
    for (const v of ['no-autospace', 'normal']) {
      const context = await browser.newContext(), page = await context.newPage();
      await page.setContent(`<!doctype html><html ${attr}><head><meta charset="utf-8">${head}<style>body{margin:0;font:16px sans-serif}p{display:inline-block;white-space:pre;text-autospace:${v}}</style></head><body><p>日本!</p></body></html>`);
      w[v] = await page.evaluate(() => document.querySelector('p').getBoundingClientRect().width);
      await context.close();
    }
    if (w.normal - w['no-autospace'] > 0.5) spaced.push(`${attr}${head}`);
  }
  expect(spaced).toEqual(browserName === 'chromium' ? [meta('zh'), meta('zh-CN'), meta('ja') + meta('zh')] : []);
});

test('a collapsible segment break between wide characters: each pair spaced is rejected', async ({page}) => {
  // Firefox removes it (CSS Text 3 §4.1.3), so the two meet; Chromium and WebKit keep a space.
  const texts = ['日本\nｱｲｳ', 'ｱ\n日', '日\n〆', '〆\n日', '日\nㄅ', '日\n가', '日\nꀀ', '日\n𛀁', 'あ\nｶ', '日\na', 'a\n日', '日 \n 〆', '1\nあ'];
  for (const lang of ['ja', 'zh']) {
    await page.setContent(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>div{font:16px sans-serif;white-space:nowrap}span{display:inline-block}</style><body>${texts.map(t => ['no-autospace', 'normal'].map(v => `<div><span style="text-autospace:${v}">${esc(t)}</span></div>`).join('')).join('')}</body></html>`);
    const w = await page.evaluate(() => [...document.querySelectorAll('span')].map(s => s.getBoundingClientRect().width));
    expect(texts.filter((t, i) => w[2 * i + 1] - w[2 * i] > 0.5 && autospaceIssue([t], {lang}) === null), lang).toEqual([]);
  }
});

test('invisible characters between an ideograph and a letter or digit: each one spaced is rejected', async ({page}) => {
  // Firefox looks past joiners, bidi controls, emoji modifiers and tags (WebKit past a preserved tab).
  const texts = ['年\u2068123\u2069月', '日\u200Da', '日\u200Ca', 'a\u200D日', '1\u2066日', '日\u00ADa', '日\u200Ea', '日\u202Aa\u202C', '日\u2060a', '日\uFEFFa', '日\u{1F3FB}a', '日\u{E0041}a', '日\u{E0001}a', '日\tA', 'あ\u200D1'];
  await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>div{font:16px sans-serif;white-space:pre}span{display:inline-block}</style><body>${texts.map(t => ['no-autospace', 'normal'].map(v => `<div><span style="text-autospace:${v}">${esc(t)}</span></div>`).join('')).join('')}</body></html>`);
  const w = await page.evaluate(() => [...document.querySelectorAll('span')].map(s => s.getBoundingClientRect().width));
  expect(texts.filter((t, i) => w[2 * i + 1] - w[2 * i] > 0.5 && autospaceIssue([t]) === null)).toEqual([]);
});

// mulberry32
let seed = 20261205;
const random = n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * n); };
const alphabet = [...'日本語漢字記事々〆〇ぁあいうゝゞアイウーヽヾｱｲｳﾞ한국어ㄅㄆ', ...'abcXYZ019éßαЖאش', ...'ＡＢ０１①Ⅳ²', ...'「」（）、。・：！？〜…—‐-.,:;!?()[]/ 　', ...'゙〪́⺀⼀㇀㈱★©¥'];
const randomCases = count => {
  const cases = [];
  while (cases.length < count) {
    let text = '';
    for (let i = 0, n = 2 + random(10); i < n; i++) text += alphabet[random(alphabet.length)];
    text = text.replaceAll('…', '').trim();
    if ([...text].length < 2) continue;
    const chars = [...text], cut = random(3) ? null : [1 + random(chars.length - 1), 1 + random(chars.length - 1)].sort((a, b) => a - b);
    const parts = cut && cut[0] < cut[1] ? [chars.slice(0, cut[0]).join(''), chars.slice(cut[0], cut[1]).join(''), chars.slice(cut[1]).join('')] : [text];
    cases.push({parts, segments: parts.length === 3 ? [`${parts[0]} ${parts[2]}`, parts[1]] : parts});
  }
  return cases;
};

test('text autospaceIssue accepts is as wide under every value as under no-autospace', async ({page}) => {
  const cases = randomCases(20000), accepted = cases.filter(c => autospaceIssue(c.segments) === null), rejected = cases.filter(c => autospaceIssue(c.segments) !== null);
  expect(accepted.length).toBeGreaterThan(3000);
  expect(accepted.filter(c => c.parts.length === 3).length).toBeGreaterThan(300);
  const html = parts => parts.length === 3 ? `${esc(parts[0])}<span>${esc(parts[1])}</span>${esc(parts[2])}` : esc(parts[0]);
  const widths = async (list, value) => {
    await page.setContent(`<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>body{margin:0}div{font:16px/20px sans-serif;white-space:pre;width:max-content;text-autospace:${value}}</style></head><body>${list.map(c => `<div>${html(c.parts)}</div>`).join('')}</body></html>`);
    return page.evaluate(() => [...document.querySelectorAll('div')].map(d => d.getBoundingClientRect().width));
  };
  const base = await widths(accepted, 'no-autospace');
  for (const value of values) {
    const w = await widths(accepted, value);
    expect(accepted.filter((c, i) => Math.abs(w[i] - base[i]) > 0.001).map(c => c.parts.join('|')), value).toEqual([]);
  }
  // Not vacuous: normal widens many of the strings it rejects.
  const rejectedBase = await widths(rejected, 'no-autospace'), rejectedNormal = await widths(rejected, 'normal');
  expect(rejected.filter((c, i) => rejectedNormal[i] - rejectedBase[i] > 1).length).toBeGreaterThan(rejected.length / 4);
});

const fixture = new URL('../packages/veriss/text-metrics/fixtures/japanese-variable.ttf', import.meta.url);
const face = `@font-face{font-family:"NotoJP";src:url(data:font/ttf;base64,${readFileSync(fixture).toString('base64')})}`;
const css = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px;text-autospace:normal}.t{justify-self:start;white-space:nowrap}';
let metrics;
test.beforeAll(async () => { metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture.pathname}}}); });

test('a page with text-autospace: normal on body: accepted text is laid out (the browser draws it as under no-autospace), spaced text is Unknown', async ({page}) => {
  const font = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
  for (const [content, accepted] of [['日本語のテキスト幅検査。', true], ['英語 ABC 123 本日', true], ['「ABC」の確認・テキスト', true], ['日本語ABC', false], ['2024年', false]]) {
    const report = await metrics.withGeneratedText(o => analyzeHTML(`<html lang="ja"><body><p class="t">${esc(content)}</p></body></html>`, o), {name: 'P', css, viewport: {min: 320, max: 800, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes: {'.t': {text: {font, content}, wrap: 'one-line'}}});
    const messages = (report.diagnostics ?? []).filter(d => d.severity === 'unknown').map(d => d.message);
    expect(report.status === 'verified', `${content}: ${messages.join('\n')}`).toBe(accepted);
    if (!accepted) expect(messages.some(m => /text-autospace/.test(m)), messages.join('\n')).toBe(true);
    const width = async value => {
      await page.setContent(`<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>${face}${css}.t{text-autospace:${value}}</style></head><body><p class="t">${esc(content)}</p></body></html>`);
      await page.evaluate(() => document.fonts.ready);
      return page.evaluate(() => document.querySelector('.t').getBoundingClientRect().width);
    };
    const plain = await width('no-autospace'), spaced = await width('normal');
    if (accepted) expect(spaced, content).toBe(plain);
    else expect(spaced - plain, content).toBeCloseTo(2, 1);
  }
});
