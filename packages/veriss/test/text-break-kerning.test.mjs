import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// Chromium shapes a paragraph's script run as a whole and picks a line's end from those glyph positions. A glyph
// carries the kerning toward the next glyph in its advance (HarfBuzz), so a line that ends inside a kerning pair is
// as wide as its own glyphs plus that pair's kerning when Chromium decides whether it fits. Where the kerning is
// negative, Chromium reshapes the line on its own and takes that width (measured: 日日ど|ご日 at 22px does not fit
// 65.5px), so the width that has to fit is the line's own advance plus the pair's kerning where it is positive.
// Noto Sans JP kerns 46 pairs of kana by a positive amount at a break opportunity (パン and バン +0.05em, くみ +0.04em);
// Roboto none in ASCII.
const fixture = name => fileURLToPath(new URL(`../text-metrics/fixtures/${name}`, import.meta.url));
const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture('japanese-variable.ttf')}}});
const jp = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
const width = text => metrics.measureText({font: jp, text, lang: 'ja'}).width;
const lineCount = (profile, w) => profile.filter(entry => entry.atLeastInlineSize <= w).at(-1).lines;

test('a line ending inside a positive kerning pair needs room for the kerning, as in Chromium', () => {
  const kerning = width('パン') - width('パ') - width('ン');
  assert.ok(kerning > 0.7, String(kerning)); // +0.05em at 16px
  // Chromium (measured): 日日 / パン日 / 日 at 48.4px and 48.7px (日日パ is 48px on its own, 48.8px with the kerning),
  // 日日パ / ン日日 at 48.9px.
  for (const lang of ['ja', undefined]) {
    const {profile} = metrics.breakLines({font: jp, text: '日日パン日日', lang});
    assert.equal(lineCount(profile, 48.4), 3, `48.4 ${lang}`);
    assert.equal(lineCount(profile, 48.7), 3, `48.7 ${lang}`);
    assert.equal(lineCount(profile, 48.9), 2, `48.9 ${lang}`);
  }
  // Kana pairs with kerning on both sides of the break: どカ / ごて / ちご at 22px (ご kerns +0.01em toward て).
  const {profile} = metrics.breakLines({font: {...jp, size: 22}, text: 'どカごてちご', lang: 'ja'});
  assert.equal(lineCount(profile, 66.15), 3);
  // The kerning toward a character that starts the next line counts only where the two share a script run (Chromium
  // shapes runs on their own): 日 and パ never kern.
  const across = metrics.breakLines({font: jp, text: '日日日パン', lang: 'ja'});
  assert.equal(lineCount(across.profile, metrics.measureText({font: jp, text: '日日日', lang: 'ja'}).bound), 2);
});

test('the contract does not verify a box at a width where Chromium wraps a kerned line once more', () => {
  const text = '日日パン日日';
  const report = analyzeHTML(`<html lang="ja"><body><p class="t">${text}</p></body></html>`, metrics.resolveOptions({
    name: 'Case', css: '*{margin:0;padding:0;box-sizing:border-box}body{font-family:NotoJP;font-size:16px;line-height:24px}.t{width:48.5px}',
    viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
    boxes: {'.t': {text: {font: jp, content: text}, wrap: 'normal'}},
  }));
  const row = report.sizes.find(s => s.box === '.t' && s.rect);
  // Chromium: 3 lines (72px). Anything else must not be claimed.
  if (report.status === 'verified') assert.equal(Number(row.rect.blockSize.constant), 72);
});

// The reviewer's string: Chromium, Firefox and WebKit set it in 5 lines at 80px (every line but the last exactly
// 80px wide). The model's bound adds the rounding allowance to each line, so no 5-character line fits 80px and it
// claims 6 lines. That is the exact-fit rule (a line whose shaped width lies within the allowance of the box), fixed on
// its own branch (feat/exact-fit-width); this records the case.
test('a line exactly as wide as the box is not claimed to wrap (exact fit)', {todo: 'exact fit: feat/exact-fit-width'}, () => {
  const {profile} = metrics.breakLines({font: jp, text: '日本語のテキスト幅検査。折り返しを確認します。', lang: 'ja'});
  for (const w of [64, 80, 96]) assert.ok([null, {64: 6, 80: 5, 96: 4}[w]].includes(lineCount(profile, w)), `${w}: ${lineCount(profile, w)}`);
});
