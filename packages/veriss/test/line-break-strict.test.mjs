// line-break: strict breaks as auto does in Chromium (the layout's model) and Firefox except before a small kana or ー
// (e2e/layout-line-break-strict.spec.mjs): text without them is laid out as under auto; text with them, and text that is
// not known, stays Unknown. (WebKit breaks some ASCII differently under strict; wrapping text is Unknown for WebKit.)
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {strictLineBreakIssue} from '../src/text.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';
import {analyzeHTML} from '../src/html.mjs';

test('strict breaks text as auto does unless it has a small kana or ー', () => {
  for (const text of ['日本語の記事です。', '特集 2024年12月号', 'Hello world', '10:00〜18:00', '¥1,200（税込）', 'ギフト・カタログ', 'e-mail 1/2 2024/12/05', 'https://example.com/a?b=c', 'Hello!world', 'Café crème', '※ 送料無料 ★'])
    assert.equal(strictLineBreakIssue([text]), null, text);
  // Small kana and the prolonged sound mark (class CJ): no break before them under strict in Chromium.
  for (const text of ['ショップ', 'カード', 'ちょっと', 'ゎ']) assert.match(strictLineBreakIssue([text]), /under strict/, text);
  // Characters outside the measured set (an emoji, a CJK hyphen, a halfwidth small kana).
  for (const text of ['🎁', '‐', 'ｯ']) assert.match(strictLineBreakIssue([text]), /measured/, text);
  assert.equal(strictLineBreakIssue(['a\n-\tb']), null);
  // Several pieces (inline elements, generated text, a contract's text): any of them may hold one.
  assert.equal(strictLineBreakIssue(['日本 語', '記事']), null);
  assert.match(strictLineBreakIssue(['日本', 'ょ']), /under strict/);
});

test('strict: dynamic text is checked over its declared characters, and unknown without them', () => {
  assert.match(strictLineBreakIssue(['価格 …']), /dynamic/);
  assert.equal(strictLineBreakIssue(['価格 …'], {characters: '0123456789'}), null);
  assert.match(strictLineBreakIssue(['…'], {characters: 'アー'}), /under strict/);
  // Bounded dynamic text (max-length alone): printable ASCII, which strict breaks as auto does.
  const ascii = Array.from({length: 95}, (_, i) => String.fromCharCode(32 + i)).join('');
  assert.equal(strictLineBreakIssue(['…'], {characters: ascii}), null);
});

const run = (css, html) => analyzeHTML(`<html lang="ja"><body>${html}</body></html>`, {name: 'P', css: `*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.a{height:40px}body{line-break:strict}${css}`, viewport: {min: 320, max: 1200, height: {min: 300, max: 900}}, boxes: {'.a': {minInlineSize: 0, intrinsicBlockSize: 40}}});
const reasons = r => (r.diagnostics ?? []).filter(d => d.severity === 'unknown').map(d => d.message);

test('line-break: strict on body: boxes without text and text without affected characters are laid out', () => {
  assert.equal(run('', '<div class="a"></div>').status, 'verified');
  assert.equal(run('', '<div class="w"><div class="a"></div></div>').status, 'verified');
  // Text leaves (sized by a contract here: the text's characters decide).
  const leaf = text => run('', `<div class="a">${text}</div>`);
  assert.equal(leaf('日本語の記事').status, 'verified');
  const r = leaf('ショップ');
  assert.equal(r.status, 'unknown');
  assert.ok(reasons(r).some(m => /line-break/.test(m) && /ョ/.test(m)), reasons(r).join('\n'));
  // An inline element inside the text is part of it.
  assert.equal(leaf('日本<b>ショップ</b>').status, 'unknown');
  assert.equal(leaf('日本<b>語</b>').status, 'verified');
  // Bounded dynamic text: its characters are printable ASCII.
  assert.ok(!reasons(leaf('<span data-veriss="max-length: 8">…</span>')).some(m => /line-break/.test(m)));
});

test('strict on an inline element inside an auto text: the whole text is checked', () => {
  const plain = '*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.a{height:40px}';
  const r = analyzeHTML('<html lang="ja"><body><div class="a">ち<span class="s">ょちょ</span>ち</div></body></html>', {name: 'P', css: `${plain}.s{line-break:strict}`, viewport: {min: 320, max: 1200, height: {min: 300, max: 900}}, boxes: {'.a': {minInlineSize: 0, intrinsicBlockSize: 40}}});
  assert.equal(r.status, 'unknown');
  assert.ok(reasons(r).some(m => /line-break/.test(m)), reasons(r).join('\n'));
  const ok = analyzeHTML('<html lang="ja"><body><div class="a">ち<span class="s">ちち</span>ち</div></body></html>', {name: 'P', css: `${plain}.s{line-break:strict}`, viewport: {min: 320, max: 1200, height: {min: 300, max: 900}}, boxes: {'.a': {minInlineSize: 0, intrinsicBlockSize: 40}}});
  assert.equal(ok.status, 'verified', reasons(ok).join('\n'));
});

const fixture = fileURLToPath(new URL('../text-metrics/fixtures/japanese-variable.ttf', import.meta.url));
const font = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
const measuredRun = async (css, html, content, extra = {}, viewport = {min: 56, max: 300}) => {
  const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture}}});
  const options = {name: 'P', css: `*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px}${css}`, viewport: {...viewport, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes: {'.t': {text: {font, content, ...extra}, wrap: 'normal'}}};
  return metrics.withGeneratedText(o => analyzeHTML(`<html lang="ja"><body>${html}</body></html>`, o), options);
};

test('strict: generated text (::before / ::after) is checked', async () => {
  for (const css of ['body{line-break:strict}.t::after{content:"ょちょちょ"}', 'body{line-break:strict}.t::before{content:"ちょちょちょ"}']) {
    const r = await measuredRun(css, '<p class="t">ちちちちち</p>', 'ちちちちち');
    assert.equal(r.status, 'unknown', css);
    assert.ok(reasons(r).some(m => /line-break/.test(m)), reasons(r).join('\n'));
  }
  // (From 120px: the seven kana are exactly 112px, which fit from 112px on Linux and from 111.984375px on macOS (1000
  // units per em: text.mjs exactFit), so a range across that unit is Unknown.)
  const ok = await measuredRun('body{line-break:strict}.t::after{content:"ちち"}', '<p class="t">ちちちちち</p>', 'ちちちちち', {}, {min: 120, max: 300});
  assert.equal(ok.status, 'verified', reasons(ok).join('\n'));
});

test('strict: the text a contract measured is checked, not only the DOM', async () => {
  const r = await measuredRun('body{line-break:strict}', '<p class="t" data-veriss="chars: \'ち\'">…</p>', 'ちょちょちょちょちょちょ');
  assert.equal(r.status, 'unknown');
  assert.ok(reasons(r).some(m => /line-break/.test(m)), reasons(r).join('\n'));
  const dom = await measuredRun('body{line-break:strict}', '<p class="t">ちちちちちちちちちちちち</p>', 'ちょちょちょちょちょちょ');
  assert.equal(dom.status, 'unknown');
});

test('line-break: strict that cannot move a break is laid out; other values stay Unknown', () => {
  // white-space: nowrap: no soft wrap opportunity to move.
  assert.equal(run('.a{white-space:nowrap}', '<div class="a">ショップ</div>').status, 'verified');
  // Set back to auto below: the text is laid out as under auto.
  assert.equal(run('.a{line-break:auto}', '<div class="a">ショップ</div>').status, 'verified');
  for (const value of ['normal', 'loose', 'anywhere']) assert.equal(run(`.a{line-break:${value}}`, '<div class="a">日本</div>').status, 'unknown', value);
});
