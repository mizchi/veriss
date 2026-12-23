// text-autospace (CSS Text 4): normal inserts 1/8 em between an ideograph (Han, kana) and a letter or digit, in
// Chromium, Firefox and WebKit alike; the initial value is no-autospace in all three (e2e/layout-text-autospace.spec.mjs).
// The insertion is not modeled: text where it cannot happen (no ideograph next to a letter or digit) is laid out as under
// no-autospace; text where it can, or that is not known, stays Unknown.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {autospaceIssue} from '../src/text.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';
import {analyzeHTML} from '../src/html.mjs';

test('autospace: text with no ideograph next to a letter or digit is unchanged', () => {
  for (const text of ['日本語の記事です。', 'Hello world', '特集 2024 年', '漢字 abc', '漢字!abc', '（abc）', '「a」', 'ＡＢＣ日本', 'カーテン', '々ゝ', '10:00〜18:00', '¥1,200（税込）', 'Café crème', '한국어 abc', '한국어', 'ㄅㄆ'])
    assert.equal(autospaceIssue([text]), null, text);
  for (const text of ['日本語ABC', 'abc日', '日a', 'あ1', '1あ', 'カタカナABC', '2024年', '日本é', '日本α', 'ーA', '日本Ⅳ', '々〆', '한a', '한日', 'ｶﾀｶﾅ日'])
    assert.match(autospaceIssue([text]), /autospace|inserts/, text);
});

test('autospace: across pieces (inline elements, generated text) the neighbours are not known', () => {
  // Pieces are joined in an order that is not known: an ideograph and a letter or digit at the edge of pieces (or next
  // to a space, where text nodes were joined) may meet.
  assert.match(autospaceIssue(['日本 語', 'abc']), /inserts|autospace/);
  assert.match(autospaceIssue(['日本', '1']), /inserts|autospace/);
  // Neither side has one at an edge: they cannot meet.
  assert.equal(autospaceIssue(['日本。', '「abc」']), null);
  assert.equal(autospaceIssue(['日本語', '記事']), null);
  assert.equal(autospaceIssue(['abc', 'def']), null);
});

test('autospace: dynamic text is checked over its declared characters, and unknown without them', () => {
  assert.match(autospaceIssue(['価格 …']), /dynamic/);
  assert.equal(autospaceIssue(['価格 …'], {characters: '円'}), null);
  assert.match(autospaceIssue(['価格 …'], {characters: '0123456789'}), /inserts|autospace/);
  assert.equal(autospaceIssue(['price …'], {characters: '0123456789'}), null);
});

const run = (css, html) => analyzeHTML(`<html lang="ja"><body>${html}</body></html>`, {name: 'P', css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.a{height:40px}body{text-autospace:normal}${css}`, viewport: {min: 320, max: 1200, height: {min: 300, max: 900}}, boxes: {'.a': {minInlineSize: 0, intrinsicBlockSize: 40}}});
const reasons = r => (r.diagnostics ?? []).filter(d => d.severity === 'unknown').map(d => d.message);

test('text-autospace: normal on body: boxes without text and text without an ideograph next to a letter are laid out', () => {
  assert.equal(run('', '<div class="a"></div>').status, 'verified', reasons(run('', '<div class="a"></div>')).join('\n'));
  assert.equal(run('', '<div class="w"><div class="a"></div></div>').status, 'verified');
  const leaf = text => run('', `<div class="a">${text}</div>`);
  assert.equal(leaf('日本語の記事').status, 'verified');
  const r = leaf('日本語ABC');
  assert.equal(r.status, 'unknown');
  assert.ok(reasons(r).some(m => /text-autospace/.test(m)), reasons(r).join('\n'));
  // One line (nowrap) changes nothing: the spacing widens the text all the same.
  assert.equal(run('.a{white-space:nowrap}', '<div class="a">日本語ABC</div>').status, 'unknown');
  // An inline element inside the text is part of it.
  assert.equal(leaf('日本<b>ABC</b>').status, 'unknown');
  assert.equal(leaf('日本<b>語</b>').status, 'verified');
});

test('text-autospace: no-autospace (the initial value) and its CSS-wide keywords are inert; other values are checked', () => {
  assert.equal(run('.a{text-autospace:no-autospace}', '<div class="a">日本語ABC</div>').status, 'verified');
  assert.equal(run('.a{text-autospace:initial}', '<div class="a">日本語ABC</div>').status, 'verified');
  assert.equal(run('.a{text-autospace:inherit}', '<div class="a">日本語ABC</div>').status, 'unknown');
  assert.equal(run('.a{text-autospace:unset}', '<div class="a">日本語ABC</div>').status, 'unknown');
  // Without the body rule: unset and inherit take the parent's no-autospace.
  const plain = (css, html) => analyzeHTML(`<html lang="ja"><body>${html}</body></html>`, {name: 'P', css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.a{height:40px}${css}`, viewport: {min: 320, max: 1200, height: {min: 300, max: 900}}, boxes: {'.a': {minInlineSize: 0, intrinsicBlockSize: 40}}});
  assert.equal(plain('.a{text-autospace:inherit}', '<div class="a">日本語ABC</div>').status, 'verified');
  // Firefox and WebKit space under ideograph-alpha / ideograph-numeric (Chromium drops them): checked like normal.
  for (const value of ['ideograph-alpha', 'ideograph-numeric', 'auto', 'ideograph-alpha ideograph-numeric', 'ideograph-alpha insert']) {
    assert.equal(plain(`.a{text-autospace:${value}}`, '<div class="a">日本語ABC</div>').status, 'unknown', value);
    assert.equal(plain(`.a{text-autospace:${value}}`, '<div class="a">日本語の記事</div>').status, 'verified', value);
  }
  // A value no browser reads stays Unknown.
  assert.equal(plain('.a{text-autospace:bogus}', '<div class="a">日本語の記事</div>').status, 'unknown');
  // An inline element with normal inside no-autospace text: the whole text is checked.
  assert.equal(plain('.s{text-autospace:normal}', '<div class="a">日本<span class="s">語</span>ABC</div>').status, 'unknown');
  assert.equal(plain('.s{text-autospace:normal}', '<div class="a">日本<span class="s">語</span>記事</div>').status, 'verified');
});

const fixture = fileURLToPath(new URL('../text-metrics/fixtures/japanese-variable.ttf', import.meta.url));
const font = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
// Checked as far as text-autospace goes: no error, and no Unknown from it (the line count stays Unknown in the fit rule's
// windows, a layout unit around each step, where the viewport range crosses one).
const autospaceClear = r => r.status !== 'violated' && !reasons(r).some(m => /text-autospace|autospace/.test(m));
const measuredRun = async (css, html, content, extra = {}) => {
  const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture}}});
  const options = {name: 'P', css: `*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px}${css}`, viewport: {min: 56, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes: {'.t': {text: {font, content, ...extra}, wrap: 'normal'}}};
  return metrics.withGeneratedText(o => analyzeHTML(`<html lang="ja"><body>${html}</body></html>`, o), options);
};

test('text-autospace: generated text and the text a contract measured are checked', async () => {
  const after = await measuredRun('body{text-autospace:normal}.t::after{content:"A"}', '<p class="t">ちちちちち</p>', 'ちちちちち');
  assert.equal(after.status, 'unknown');
  assert.ok(reasons(after).some(m => /text-autospace/.test(m)), reasons(after).join('\n'));
  const contract = await measuredRun('body{text-autospace:normal}', '<p class="t" data-veriss="chars: \'ち\'">…</p>', 'ちちA');
  assert.equal(contract.status, 'unknown');
  // The contract's text is the whole text, not a piece of it: its spaces part ideographs from letters.
  const spaced = await measuredRun('body{text-autospace:normal}', '<p class="t">英語 ABC 本日</p>', '英語 ABC 本日');
  assert.ok(autospaceClear(spaced), reasons(spaced).join('\n'));
  const joined = await measuredRun('body{text-autospace:normal}', '<p class="t">英語 ABC 本日</p>', '英語ABC 本日');
  assert.equal(joined.status, 'unknown');
  const ok = await measuredRun('body{text-autospace:normal}', '<p class="t">ちちちちち</p>', 'ちちちちち');
  assert.ok(autospaceClear(ok), reasons(ok).join('\n'));
});

test('autospace: under a Chinese lang, Chromium spaces ideographs from other punctuation (! , . @ § …)', () => {
  // Measured in Chromium over every BMP code point next to 日 under lang zh (and every primary language subtag): the
  // Chinese languages make Po punctuation but " ' * / · † ‡ … and the fullwidth, halfwidth and CJK forms a letter.
  // Firefox and WebKit do not; nor does Chromium under ja, ko, en or no lang. A dynamic lang may be Chinese.
  for (const lang of ['zh', 'zh-Hans', 'zh-Hant', 'ZH-TW', 'yue', 'cmn', 'nan', 'hak', 'lzh', '<dynamic>', ['ja', 'zh']])
    for (const text of ['日本!', '!日', '東京,大阪.', 'あ@', '日§', '日¿'])
      assert.match(autospaceIssue([text], {lang}) ?? '', /inserts|autospace/, `${lang} ${text}`);
  for (const lang of ['zh', 'yue'])
    for (const text of ['日本。', '日本、', '日·', '日本！', '日*', '日/', '日"', "日'", '日†', 'a!b', '日 !'])
      assert.equal(autospaceIssue([text], {lang}), null, `${lang} ${text}`);
  for (const lang of [undefined, '', 'ja', 'ko', 'en', 'zh_CN', 'chi', 'zho', 'en-Hans', ['ja', 'ko']])
    assert.equal(autospaceIssue(['日本!'], {lang}), null, String(lang));
  // Across pieces as well.
  assert.match(autospaceIssue(['日本', '!'], {lang: 'zh'}) ?? '', /inserts|autospace/);
});

test('autospace: Tangut, Khitan and Nushu are ideographs in Chromium', () => {
  for (const text of ['𛅰𛅱1', 'a𛅰', '𗀀1', '1𘬀', '𘴀a', '𖿠a', '𖿡1', '𘬿1', '𘶀a', '𛋻1'])
    assert.match(autospaceIssue([text]) ?? '', /inserts|autospace/, text);
  for (const text of ['𛅰𛅱𛅲', '𛅰 1', '𗀀𗀁']) assert.equal(autospaceIssue([text]), null, text);
});

test('autospace: Firefox and WebKit space the supplementary kana as letters, and U+16FE2 as an ideograph', () => {
  for (const text of ['日𛀁', '𛀁日', 'あ𛀂', '𚿰日', '𛄲日', '𛅐あ', '𛅤日', '\u{16FE2}a', '1\u{16FE2}'])
    assert.match(autospaceIssue([text]) ?? '', /inserts|autospace/, text);
});

test('autospace: invisible characters (joiners, bidi controls, soft hyphen, emoji modifiers, tags, tabs) do not part neighbours', () => {
  // Firefox looks past them (WebKit past a preserved tab): 年⁨123⁩月 is spaced on both sides of the digits.
  for (const text of ['年⁨123⁩月', '日‍a', 'a‌日', '日­a', '日‎a', '日‪a‬', '1⁦日', '日\u{1F3FB}a', '日\u{E0041}a', '日‍‍a', '日\tA'])
    assert.match(autospaceIssue([text]) ?? '', /inserts|autospace/, JSON.stringify(text));
  // At the edge of a piece behind an invisible one.
  assert.match(autospaceIssue(['日‍', 'a']) ?? '', /inserts|autospace/);
  assert.match(autospaceIssue(['日', '⁦a']) ?? '', /inserts|autospace/);
  for (const text of ['日‍本', 'a‍b', '日 ‍a', '日‍ a']) assert.equal(autospaceIssue([text]), null, JSON.stringify(text));
});

test('text-autospace: lang zh on the root or the element makes punctuation next to an ideograph Unknown', async () => {
  const zh = async (htmlAttr, html, content) => {
    const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture}}});
    return analyzeHTML(`<html ${htmlAttr}><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css: `*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px;text-autospace:normal}.t{white-space:nowrap;justify-self:start}`, viewport: {min: 56, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes: {'.t': {text: {font, content}, wrap: 'one-line'}}}));
  };
  const root = await zh('lang="zh"', '<p class="t">日本!</p>', '日本!');
  assert.equal(root.status, 'unknown');
  assert.ok(reasons(root).some(m => /text-autospace/.test(m)), reasons(root).join('\n'));
  assert.equal((await zh('lang="ja"', '<p class="t" lang="zh-Hant">日本!</p>', '日本!')).status, 'unknown');
  assert.equal((await zh('lang="ja"', '<p class="t">日本!</p>', '日本!')).status, 'verified');
  assert.equal((await zh('lang="zh"', '<p class="t">日本。</p>', '日本。')).status, 'verified');
});

test('text-autospace: a ::before / ::after with its own text-autospace is checked with the text', async () => {
  // Firefox spaces 日本 from the ::after's 1 under the pseudo-element's own normal, with no-autospace on the paragraph.
  const own = await measuredRun('.t::after{content:"1";text-autospace:normal}', '<p class="t">日本</p>', '日本1');
  assert.equal(own.status, 'unknown');
  assert.ok(reasons(own).some(m => /text-autospace/.test(m)), reasons(own).join('\n'));
  const kana = await measuredRun('.t::after{content:"の";text-autospace:normal}', '<p class="t">日本</p>', '日本の');
  assert.ok(autospaceClear(kana), reasons(kana).join('\n'));
});

test('autospace: Firefox removes a collapsible segment break between wide characters, which then meet', () => {
  // CSS Text §4.1.3 (measured in Firefox under white-space: normal; Chromium and WebKit keep the space).
  for (const text of ['ｱ\n日', '日\n〆', '〆\n日', 'あ\nｶ', '日\n𛀁', '日\nㄅ', '日 \n 〆', '日\r\n〆', '日\n\n〆'])
    assert.match(autospaceIssue([text]) ?? '', /inserts|autospace/, JSON.stringify(text));
  // A narrow side keeps the space (日\na is spaced nowhere); so does Hangul; a space alone parts them.
  for (const text of ['日\na', 'a\n日', '1\nあ', '日\n가', '日 〆', '日\nＡ', '日\n。']) assert.equal(autospaceIssue([text]), null, JSON.stringify(text));
});

test('text-autospace: the content-language pragma sets the document language where <html> has no lang', async () => {
  const run = async (htmlAttr, head) => {
    const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture}}});
    return analyzeHTML(`<!doctype html><html ${htmlAttr}><head>${head}</head><body><p class="t">日本!</p></body></html>`, metrics.resolveOptions({name: 'P', css: `*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px;text-autospace:normal}.t{white-space:nowrap;justify-self:start}`, viewport: {min: 56, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes: {'.t': {text: {font, content: '日本!'}, wrap: 'one-line'}}}));
  };
  const meta = c => `<meta http-equiv="content-language" content="${c}">`;
  // Measured in Chromium: the last pragma wins; a lang attribute on <html> (even empty) overrides it.
  for (const head of [meta('zh'), meta('zh-CN'), '<meta http-equiv="Content-Language" content="ZH">', meta('ja') + meta('zh'), meta('yue')])
    assert.equal((await run('', head)).status, 'unknown', head);
  // One not a single language tag (a list, spaces) is not modeled: as though it may be Chinese.
  for (const head of [meta('zh,ja'), meta(' zh'), meta('zh') + meta('ja zh')]) assert.equal((await run('', head)).status, 'unknown', head);
  for (const [attr, head] of [['', ''], ['', meta('ja')], ['', meta('zh') + meta('ja')], ['lang="ja"', meta('zh')], ['lang=""', meta('zh')]])
    assert.equal((await run(attr, head)).status, 'verified', `${attr} ${head}`);
});

test('text-autospace: in a fragment the document language is not known (it may be Chinese)', async () => {
  const run = async (html, content) => {
    const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture}}});
    return analyzeHTML(html, metrics.resolveOptions({name: 'F', css: `.w{display:grid;grid-template-columns:minmax(0,1fr)}*{margin:0;padding:0}.t{text-autospace:normal;white-space:nowrap;justify-self:start;font:16px/24px NotoJP}`, viewport: {min: 56, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes: {'.t': {text: {font, content}, wrap: 'one-line'}}}));
  };
  const frag = await run('<div class="w"><p class="t">日本!</p></div>', '日本!');
  assert.equal(frag.status, 'unknown');
  assert.ok(reasons(frag).some(m => /text-autospace/.test(m)), reasons(frag).join('\n'));
  // A lang inside the fragment decides it; text with no punctuation next to an ideograph is unaffected.
  assert.equal((await run('<div class="w" lang="ja"><p class="t">日本!</p></div>', '日本!')).status, 'verified');
  assert.equal((await run('<div class="w"><p class="t">日本。</p></div>', '日本。')).status, 'verified');
});

test('autospace: invisible characters next to a removed segment break are looked past', () => {
  for (const text of ['日\n\u200Dｱ', '日\u200D\nｱ', '日\u2066\n\u2069ｱ', '日\u200D\n\u200Dｶﾞ'])
    assert.match(autospaceIssue([text]) ?? '', /inserts|autospace/, JSON.stringify(text));
  assert.equal(autospaceIssue(['日\n\u200Da']), null);
});
