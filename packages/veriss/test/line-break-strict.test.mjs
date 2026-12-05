// line-break: strict breaks as auto does except next to the characters measured to differ in Chromium, Firefox or
// WebKit (e2e/layout-line-break-strict.spec.mjs): text without them is laid out as under auto; text with them, and text
// that is not known, stays Unknown.
import test from 'node:test';
import assert from 'node:assert/strict';
import {strictLineBreakIssue} from '../src/text.mjs';
import {analyzeHTML} from '../src/html.mjs';

test('strict breaks text as auto does unless it has a small kana, ー, or a WebKit ASCII pair', () => {
  for (const text of ['日本語の記事です。', '特集 2024年12月号', 'Hello world', '10:00 から', '¥1,200（税込）', 'ギフト・カタログ', 'a - b', 'Café crème', '※ 送料無料 ★'])
    assert.equal(strictLineBreakIssue([text]), null, text);
  // Small kana and the prolonged sound mark (class CJ): no break before them under strict (Chromium, WebKit with lang ja).
  for (const text of ['ショップ', 'カード', 'ちょっと', 'ゎ']) assert.match(strictLineBreakIssue([text]), /under strict/, text);
  // WebKit leaves its ASCII pair table under strict: '!' before a letter, '-' before a letter, '/' before a digit.
  for (const text of ['Hello!world', 'e-mail', '1/2', 'a-é', '-×']) assert.match(strictLineBreakIssue([text]), /WebKit/, text);
  // WebKit's auto breaks a non-ASCII character from an ASCII one after ASCII punctuation in the word by its ASCII table.
  for (const text of ['時間:〜18', '10:00〜18:00', 'れ!‥#']) assert.match(strictLineBreakIssue([text]), /WebKit/, text);
  for (const text of ['10:00 〜 18:00', '2024.12.05発売', '日本 1,200円']) assert.equal(strictLineBreakIssue([text]), null, text);
  // Characters outside the measured set (an emoji, a CJK hyphen, a halfwidth small kana).
  for (const text of ['🎁', '‐', 'ｯ']) assert.match(strictLineBreakIssue([text]), /measured/, text);
  // Tabs and newlines are spaces here (they collapse or end the line).
  assert.equal(strictLineBreakIssue(['a\n-\tb']), null);
});

test('strict: the edges of inline elements may meet any edge of the text around them', () => {
  // <p>Hello <b>!</b>world</p>: textContent "Hello world" and "!": "!w" may be adjacent.
  assert.match(strictLineBreakIssue(['Hello world', '!']), /WebKit/);
  assert.equal(strictLineBreakIssue(['日本 語', '記事']), null);
  // ASCII punctuation, non-ASCII and ASCII characters may meet in one word across elements.
  assert.match(strictLineBreakIssue(['10:00', '〜18']), /WebKit/);
});

test('strict: dynamic text is checked over its declared characters, and unknown without them', () => {
  assert.match(strictLineBreakIssue(['価格 …']), /dynamic/);
  assert.equal(strictLineBreakIssue(['価格 …'], {characters: '0123456789'}), null);
  // Any two of the characters may be adjacent.
  assert.match(strictLineBreakIssue(['…'], {characters: '0123456789/'}), /WebKit/);
  assert.match(strictLineBreakIssue(['…'], {characters: 'アー'}), /under strict/);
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
});

test('line-break: strict that cannot move a break is laid out; other values stay Unknown', () => {
  // white-space: nowrap: no soft wrap opportunity to move.
  assert.equal(run('.a{white-space:nowrap}', '<div class="a">ショップ</div>').status, 'verified');
  // Set back to auto below: the text is laid out as under auto.
  assert.equal(run('.a{line-break:auto}', '<div class="a">ショップ</div>').status, 'verified');
  for (const value of ['normal', 'loose', 'anywhere']) assert.equal(run(`.a{line-break:${value}}`, '<div class="a">日本</div>').status, 'unknown', value);
});
