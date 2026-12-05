// text-autospace (CSS Text 4): normal inserts 1/8 em between an ideograph (Han, kana) and a letter or digit, in
// Chromium, Firefox and WebKit alike; the initial value is no-autospace in all three (e2e/layout-text-autospace.spec.mjs).
// The insertion is not modeled: text where it cannot happen (no ideograph next to a letter or digit) is laid out as under
// no-autospace; text where it can, or that is not known, stays Unknown.
import test from 'node:test';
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
const measuredRun = async (css, html, content, extra = {}) => {
  const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture}}});
  const options = {name: 'P', css: `*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px}${css}`, viewport: {min: 56, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes: {'.t': {text: {font, content, ...extra}, wrap: 'normal'}}};
  return metrics.withGeneratedText(o => analyzeHTML(`<html lang="ja"><body>${html}</body></html>`, o), options);
};

test('text-autospace: generated text and the text a contract measured are checked', async () => {
  const after = await measuredRun('body{text-autospace:normal}.t::after{content:"A"}', '<p class="t">ちちちちち</p>', 'ちちちちち');
  assert.equal(after.status, 'unknown');
  assert.ok(reasons(after).some(m => /text-autospace/.test(m)), reasons(after).join('\n'));
  const contract = await measuredRun('body{text-autospace:normal}', '<p class="t" data-text-chars="ち">…</p>', 'ちちA');
  assert.equal(contract.status, 'unknown');
  // The contract's text is the whole text, not a piece of it: its spaces part ideographs from letters.
  const spaced = await measuredRun('body{text-autospace:normal}', '<p class="t">英語 ABC 本日</p>', '英語 ABC 本日');
  assert.equal(spaced.status, 'verified', reasons(spaced).join('\n'));
  const joined = await measuredRun('body{text-autospace:normal}', '<p class="t">英語 ABC 本日</p>', '英語ABC 本日');
  assert.equal(joined.status, 'unknown');
  const ok = await measuredRun('body{text-autospace:normal}', '<p class="t">ちちちちち</p>', 'ちちちちち');
  assert.equal(ok.status, 'verified', reasons(ok).join('\n'));
});
