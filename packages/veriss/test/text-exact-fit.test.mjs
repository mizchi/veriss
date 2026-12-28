import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.ts';
import {loadTextMetrics} from '../src/text-node.ts';
import {exactFit, lowerBound} from '../src/text.ts';

// Found in review: lines whose shaped width is exactly the box's. The line profile stepped at each line's upper bound
// (80.078125px for ショップの / カードをち / ょっと本て), so at 80px it claimed 4 lines; Chromium fits the 80px lines: 3
// lines (72px). Chromium (Linux and macOS, --font-render-hinting=none as the layout e2e) fits a line of shaped width s
// in a box of width W iff W ≥ floor64(s), where s is not a multiple of 1/64px; at such a multiple g it fits from g on
// both, and from g − 1/64 on macOS only (text.ts exactFit). That holds at whole px sizes in the font's default
// instance (or glyphs the weight does not change); elsewhere the count is not known between a line's lower bound and
// its bound.
const fixture = name => fileURLToPath(new URL(`../text-metrics/fixtures/${name}`, import.meta.url));
const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture('japanese-variable.ttf')}, Roboto: {file: fixture('roboto-variable.ttf')}}});
const font = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
const roboto = {family: 'Roboto', size: 16, lineHeight: 24, weight: 400};
const content = 'ショップのカードをちょっと本て';
const lineCount = (profile, w) => profile.filter(e => e.atLeastInlineSize <= w).at(-1).lines;

test('the exact fit rule: floor64 of the shaped width, or a multiple g of 1/64px and the unit below it', () => {
  assert.deepEqual(exactFit(80.2578125), [80.25, 80.25]); // off the grid: fits from floor64
  assert.deepEqual(exactFit(80), [80, 80 - 1 / 64]); // on it: fits from 80, may fit from 79.984375
  assert.deepEqual(exactFit(88.0000004), [88, 88 - 1 / 64]); // letter-spacing's float error stays on the grid
  assert.deepEqual(exactFit(0), [0, 0]);
  // Elsewhere the window reaches 1/512 of the width and 2k/64px under it (k script runs).
  assert.equal(lowerBound(100, 1), Math.floor(100 * (1 - 1 / 512) * 64 - 2) / 64);
});

test('kana exactly as wide as the box are decided at the box width; only the unit below it is Unknown', () => {
  // Noto Sans JP at 400 is not its default instance (100), but its kana and kanji do not change with the weight.
  const {profile} = metrics.breakLines({font, text: content, lang: 'ja'});
  assert.equal(lineCount(profile, 80), 3); // Chromium: 72px at 80px
  assert.equal(lineCount(profile, 80 - 1 / 128), null); // fits on macOS, not on Linux
  assert.equal(lineCount(profile, 80 - 1 / 64), null);
  assert.equal(lineCount(profile, 80 - 2 / 64), 4);
  assert.equal(lineCount(profile, 64), 4);
});

test('Latin lines off the layout-unit grid are decided at every width', () => {
  // Hello world: 80.2578125px shaped, fits from 80.25 (Chromium on Linux and macOS).
  const {profile} = metrics.breakLines({font: roboto, text: 'Hello world office', lang: 'en'});
  assert.ok(profile.every(e => e.lines !== null), JSON.stringify(profile));
  assert.equal(lineCount(profile, 80.25), 2);
  assert.equal(lineCount(profile, 80.25 - 1 / 64), 3);
});

test('a fractional size, or an interpolated weight of Latin letters, keeps a window under each step', () => {
  // 16.3px: Chromium sets the glyphs up to 0.15% narrower than the shaping (Linux), 0.08% (macOS).
  const fractional = metrics.breakLines({font: {...roboto, size: 16.3}, text: 'Hello world office', lang: 'en'}).profile;
  const width = metrics.measureText({font: {...roboto, size: 16.3}, text: 'Hello world', lang: 'en'}).width;
  assert.equal(lineCount(fractional, lowerBound(width, 1)), null);
  assert.equal(lineCount(fractional, lowerBound(width, 1) - 1 / 64), 3);
  // Roboto at 700 (its default is 400): Linux rounds the deltas, up to 0.094px narrower.
  const bold = metrics.breakLines({font: {...roboto, weight: 700}, text: 'Hello world office', lang: 'en'}).profile;
  assert.ok(bold.some(e => e.lines === null));
});

const page = (width, text = content, extra = {}) => analyzeHTML('<html lang="ja"><body><p class="t">' + text + '</p></body></html>', metrics.resolveOptions({
  name: 'P', viewport: {min: width[0], max: width[1], height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px}' + (extra.css ?? ''),
  boxes: {'.t': {text: {font: {...font, ...extra.font}, content: text, lang: 'ja'}, wrap: 'normal'}}}));
const height = r => r.sizes.find(s => s.box === '.t' && s.rect)?.rect.blockSize.constant;
const unknowns = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message);

test('the text at exactly the width of its lines is laid out with Chromium\'s count', () => {
  const at = page([80, 80]);
  assert.equal(at.status, 'verified', JSON.stringify(unknowns(at)));
  assert.equal(height(at), '72');
  // A range that crosses the unit below 80px is Unknown there (the platforms differ).
  const across = page([79, 81]);
  assert.equal(across.status, 'unknown');
  assert.ok(across.diagnostics.some(d => d.code === 'U_LAYOUT_INTRINSIC' && /line may fit or not/.test(d.message)), JSON.stringify(unknowns(across)));
});

// Found in review: ちょ… with 、 and 。 in lines of exactly 5 × 16px (5 × 17.6px with letter-spacing 1.6px) was laid out
// with 7 lines at 80px (88px); Chromium gives 5.
test('lines exactly as wide as the box, with and without letter-spacing, take Chromium\'s count', () => {
  const text = 'ちょちょちょちょちょちょ、ちょちょちょ。ちょちょ';
  const plain = page([80, 80], text);
  assert.equal(plain.status, 'verified', JSON.stringify(unknowns(plain)));
  assert.equal(height(plain), '120');
  const spaced = page([88, 88], text, {css: '.t{letter-spacing:1.6px}', font: {letterSpacing: 1.6}});
  assert.equal(spaced.status, 'verified', JSON.stringify(unknowns(spaced)));
  assert.equal(height(spaced), '120');
});

// Found in review: 日本語のテキスト幅検査。折り返しを確認します。 in 80px was laid out with 6 lines; every browser gives 5.
// Chromium (Linux and macOS): 6 lines at 64px, 5 at 80px, 4 at 96px, the same one unit under each. キ|ス kerns −0.48px, so
// the lines after テキスト start off the grid: at 64 and 96 the count is Unknown, never another one.
test('a Japanese sentence of many script runs takes Chromium\'s count at whole multiples of the em', () => {
  const {profile} = metrics.breakLines({font, text: '日本語のテキスト幅検査。折り返しを確認します。', lang: 'ja'});
  assert.equal(lineCount(profile, 80), 5);
  for (const [w, lines] of [[64, 6], [96, 4], [63.984375, 6], [79.984375, 5], [95.984375, 4]]) assert.ok([lines, null].includes(lineCount(profile, w)), `${w}`);
  assert.equal(lineCount(profile, 64 + 1 / 64), 6);
  assert.equal(lineCount(profile, 96 + 1 / 64), 4);
});

// Found in review: 日本語ab日本語cd日本語ef in 48px was verified at 144px (6 lines); Chromium gives 120px (5 lines). Its
// Latin letters change with the weight (400 is not Noto Sans JP's default instance), so the exact rule is off and the
// unit under each line's bound is Unknown: never 6 lines at 48px, 5 from the bound of 日本語 (48.015625px).
test('Japanese text with Latin letters in another weight\'s instance is Unknown within each line\'s rounding, never another count', () => {
  const {profile} = metrics.breakLines({font, text: '日本語ab日本語cd日本語ef', lang: 'ja'});
  assert.equal(lineCount(profile, 48), null);
  assert.equal(lineCount(profile, 48.015625), 5);
  const at = page([48, 48], '日本語ab日本語cd日本語ef');
  assert.equal(at.status, 'unknown');
  assert.ok(at.diagnostics.some(d => d.code === 'U_LAYOUT_INTRINSIC'), JSON.stringify(unknowns(at)));
});

// A line ending inside a kerning pair (パ|ン: +0.05em in Noto Sans JP) fits with that kerning: Chromium picks line ends
// from the paragraph's shaping. Chromium (Linux and macOS): 日日パン日日 at 16px is 3 lines up to 48.78125px and 2 from
// 48.796875 = floor64(48 + 0.8); at 20px 3 lines up to 60.96875, 2 from 60.984375 (61 on the grid, macOS). Linux fits
// such a line a unit under the rule elsewhere (日日く before み at 15px in 日日パン日日くみ…, 45.6px, from 45.578125px),
// so the unit under is Unknown.
test('a line ending inside a positively kerned pair fits from its width with the kerning', () => {
  const {profile} = metrics.breakLines({font, text: '日日パン日日', lang: 'ja'});
  assert.equal(lineCount(profile, 48.78125), null);
  assert.equal(lineCount(profile, 48.765625), 3);
  assert.equal(lineCount(profile, 48.796875), 2);
  assert.equal(lineCount(profile, 48.5), 3); // the line shaped on its own (48px) would fit here
  const large = metrics.breakLines({font: {...font, size: 20}, text: '日日パン日日', lang: 'ja'}).profile;
  assert.equal(lineCount(large, 60.953125), 3);
  assert.equal(lineCount(large, 61), 2);
  const sentence = metrics.breakLines({font: {...font, size: 15}, text: '日日パン日日くみ日すてパトごて日', lang: 'ja'}).profile;
  assert.equal(lineCount(sentence, 45.578125), null);
});

// A line starting inside a kerning pair fits up to one unit narrower: Chromium (Linux and macOS) sets ハトハト at 24px in
// 3 lines from 48.703125px (ハ | トハ | ト, where ハ before ト is 24.72px wide) and 日日ハト日パン日日 at 16px in 3 lines
// from 48.78125px on macOS (日日ハ | ト日パ | ン日日), one unit under floor64 of the line's width with the kerning, and from
// 48.796875px on Linux. Off the grid Linux may need one unit over the rule (ン英マ京秒バンを at 12px after バ|ン, 96.6px wide:
// macOS fits it at 96.59375px, Linux does not).
test('a line starting inside a kerning pair, or off the layout-unit grid, may fit one unit either side of its width: those units are Unknown', () => {
  const pairs = metrics.breakLines({font: {...font, size: 24}, text: 'ハトハト', lang: 'ja'}).profile;
  assert.notEqual(lineCount(pairs, 48.703125), 4);
  assert.ok([4, null].includes(lineCount(pairs, 48.6875))); // Chromium: 4 (a line starting inside a pair may drop the kerning after it)
  assert.notEqual(lineCount(pairs, 48.71875), 4); // Chromium: 2
  assert.equal(lineCount(pairs, 48.734375), 2);
  const {profile} = metrics.breakLines({font, text: '日日ハト日パン日日', lang: 'ja'});
  assert.equal(lineCount(profile, 48.78125), null); // Chromium: 3 on macOS, 4 on Linux
  assert.ok([4, null].includes(lineCount(profile, 48.6))); // Chromium: 4
  assert.notEqual(lineCount(profile, 48.796875), 4); // Chromium: 3
  assert.equal(lineCount(profile, 48.8125), 3);
  const offGrid = metrics.breakLines({font: {...font, size: 12}, text: 'ヒフパト末さヒでぐら〜パトれバン英マ京秒バンをパト読とびバン', lang: 'ja'}).profile;
  assert.equal(lineCount(offGrid, 96.59375), null); // Chromium: 4 on macOS, 5 on Linux
  // 17 script runs, 371.28px: macOS fits it from 371.265625px, Linux (each run snapped on its own) from 371.28125px.
  const runs = metrics.breakLines({font: {...font, size: 12}, text: 'きぅちもヌ〜間せラぷ報え末に前私ァよずらすわくぃギき時：京ギプ', lang: 'ja'}).profile;
  assert.equal(lineCount(runs, 371.265625), null);
  assert.equal(lineCount(runs, 371.28125), 1);
  assert.equal(lineCount(runs, 371.25), 2);
});

// ー between hiragana and katakana kerns with both (Chromium, Linux and macOS): アーて at 100px is 288px (アー|て shaped
// apart: 294px), and へっーハト at 24px is 3 lines (へっ | ーハ | ト) from 48.234375px, floor64(23.52 + 24 + 0.72).
test('ー kerns across the hiragana and katakana runs it joins', () => {
  assert.equal(metrics.measureText({font: {...font, size: 100}, text: 'アーて', lang: 'ja'}).width, 288);
  const {profile} = metrics.breakLines({font: {...font, size: 24}, text: 'へっーハト', lang: 'ja'});
  assert.ok([4, null].includes(lineCount(profile, 48.21875))); // Chromium: 4 (Linux may reshape a line starting at ー whole)
  assert.equal(lineCount(profile, 48.234375), 3);
});

// One line's width range (text-align moves the line by it): Chromium drew 'The quick brown fox jumps over the lazy dog' at
// 19.8px in weight 700 396.046875px wide on Linux (0.41px under the shaped width less 2k/64px), and at 24px in 700
// 480.515625px. Where the exact fit rule's conditions hold the range keeps 2k/64px under the shaping.
test('a line\'s width range reaches as narrow as Chromium draws it at fractional sizes and interpolated weights', () => {
  const text = 'The quick brown fox jumps over the lazy dog';
  assert.ok(metrics.measureText({font: {...roboto, size: 19.8, weight: 700}, text, lang: 'en'}).range[0] <= 396.046875);
  assert.ok(metrics.measureText({font: {...roboto, size: 24, weight: 700}, text, lang: 'en'}).range[0] <= 480.515625);
  const plain = metrics.measureText({font: roboto, text, lang: 'en'});
  assert.equal(plain.range[0], plain.width - 2 / 64);
});

// Found in review: a line starting off the layout-unit grid in a font of 2^n units per em. Roboto 16px: Type wo starts
// at 47.7265625px (half a unit off) and is 59.140625px wide, on the grid; Chromium (Linux and macOS) fits it from
// 59.140625px, not the unit below. Roboto 15px layout Ta AV: 3 lines at 38.6875px.
test('a line starting off the layout-unit grid keeps the unit either side of its width Unknown, in any font', () => {
  const at = (size, text, w) => lineCount(metrics.breakLines({font: {...roboto, size}, text, lang: 'en'}).profile, w);
  assert.notEqual(at(16, 'wo Vo Type wo', 59.125), 2);
  assert.notEqual(at(15, 'layout Ta AV', 38.6875), 2);
});

// Found in review: a min-content box is as wide as the bound of its widest word (39.65625px for office in Roboto 16px),
// Chromium's one unit narrower (39.640625px), and red id fits the model's box by the rule but not Chromium's: 2 lines
// verified, Chromium 3. Where the count changes between the least min-content width a browser may take and the bound, the
// count at the min-content width is Unknown.
const latin = (css, text) => analyzeHTML('<html lang="en"><body><p class="t">' + text + '</p></body></html>', metrics.resolveOptions({
  name: 'P', viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: '*{margin:0;padding:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400;font-size:16px;line-height:24px}' + css,
  boxes: {'.t': {text: {font: roboto, content: text, lang: 'en'}, wrap: 'normal'}}}));
test('a min-content box whose lines change within the rounding of its width is Unknown, never fewer lines', () => {
  for (const css of ['.t{width:min-content}', 'body{display:flex;width:0}.t{flex:0 1 auto;min-width:min-content}', 'body{width:0}.t{display:inline-block}']) {
    const r = latin(css, 'office red id');
    const h = height(r);
    assert.ok(h === undefined || r.status === 'unknown' || h === '72', `${css}: ${r.status} ${h}`);
  }
  const {profile, minContent} = metrics.breakLines({font: roboto, text: 'office red id', lang: 'en'});
  assert.equal(lineCount(profile, minContent), null);
});

// Found in review: a width taken from one text's intrinsic size lays out another text. The min-content column of office
// (Roboto 16px) is 39.640625px in Chromium, where red id takes 2 lines; at the model's bound (39.65625px) it fits on one.
// The intrinsic sizes follow the fit rule: exact where it is exact (the first piece's and the whole text's widths rounded
// up to a layout unit; a later piece a unit less in Chromium), else a range from the width below which the text surely
// does not fit; a layout that depends on a range is checked at both ends, and boxes whose block sizes differ are Unknown.
const boxes = (css, html, texts, font = roboto, ua) => analyzeHTML('<html lang="en"><body>' + html + '</body></html>', metrics.resolveOptions({
  name: 'P', ua, viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: `*{margin:0;padding:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400;font-size:${font.size}px;line-height:24px}` + css,
  boxes: Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, {text: {font, content: v, lang: 'en'}, wrap: 'normal'}]))}));
// [name, css, html, texts, .t's height in Chromium (macOS and Linux)]
const intrinsicCases = [
  ['grid min-content column', '.g{display:grid;grid-template-columns:min-content}', '<div class="g"><p class="a">office</p><p class="t">red id</p></div>', {'.a': 'office', '.t': 'red id'}, 48],
  ['flex row of two items at min-content', '.f{display:flex;width:0}', '<div class="f"><div class="g"><p class="a">office</p><p class="t">red id</p></div><div class="g"><p class="b">x</p></div></div>', {'.a': 'office', '.t': 'red id', '.b': 'x'}, 48],
  ['grid max-content column beside 1fr', '.g{display:grid;grid-template-columns:max-content 1fr;width:122.90625px}', '<div class="g"><p class="a">office office</p><p class="t">red id</p></div>', {'.a': 'office office', '.t': 'red id'}, 24],
  ['absolute box in a max-content box', '.g{position:relative;width:max-content}.t{position:absolute;left:0;right:0;top:0}', '<div class="g"><p class="a">office office</p><p class="t">office red id</p></div>', {'.a': 'office office', '.t': 'office red id'}, 48],
  ['fit-content box at min-content', 'body{width:0}.g{width:fit-content}', '<div class="g"><p class="a">office</p><p class="t">red id</p></div>', {'.a': 'office', '.t': 'red id'}, 48],
  ['table auto layout', '.g{border-spacing:0;width:100px}', '<table class="g"><tbody><tr><td class="a">office</td><td class="z">office office</td></tr><tr><td class="t">red id</td><td></td></tr></tbody></table>', {'.a': 'office', '.t': 'red id', '.z': 'office office'}, 48],
];
test('a width taken from another text\'s intrinsic size gives Chromium\'s line count', () => {
  for (const [name, css, html, texts, expected] of intrinsicCases) {
    // (WebKit shares the room of the table's columns in another way.)
    const r = boxes(css, html, texts, roboto, name === 'table auto layout' ? 'chromium' : undefined);
    assert.equal(height(r), String(expected), `${name}: ${r.status} ${JSON.stringify(unknowns(r))}`);
  }
  // At a size the rule does not decide (16.3px) the range is wide: Type Type's max-content may be 72.859375px to
  // 73.078125px, office lazy takes one line at the most and two at the least. Laid out at both, the box is Unknown.
  const [, css, html] = intrinsicCases[3];
  const r = boxes(css, html.replace('office office', 'Type Type').replace('office red id', 'office lazy'), {'.a': 'Type Type', '.t': 'office lazy'}, {...roboto, size: 16.3});
  assert.equal(height(r), undefined);
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_INTRINSIC' && d.box === '.t' && /intrinsic size/.test(d.message)), JSON.stringify(unknowns(r)));
});
// Found in review: Roboto kerns T toward a space (about -0.3125px at 16px) and Chromium keeps that kerning in the piece's
// min-content width (AT&T id: 38.171875px, AT id: 18.671875px, measured on macOS and Linux with text-align start). The
// kerning toward a hanging space counts only for some alignments, so such a piece's width is a range from its shaped width
// with the kerning to the width without it.
test('a piece that kerns toward the space after it takes a min-content range that holds Chromium\'s', () => {
  const contract = text => metrics.resolveBoxes({'.t': {text: {font: roboto, content: text, lang: 'en'}, wrap: 'normal'}})['.t'];
  for (const [text, chromium] of [['AT&T id', 38.171875], ['AT id', 18.671875]]) {
    const c = contract(text);
    assert.ok(c.intrinsicLow.minInlineSize <= chromium && chromium <= c.minInlineSize, `${text}: ${c.intrinsicLow.minInlineSize} ${c.minInlineSize}`);
  }
  // The grid min-content column of AT&T id: To by takes two lines in Chromium; never one.
  const r = boxes('.g{display:grid;grid-template-columns:min-content}', '<div class="g"><p class="a">AT&amp;T id</p><p class="t">To by</p></div>', {'.a': 'AT&T id', '.t': 'To by'});
  assert.ok(height(r) === '48' || (height(r) === undefined && r.status === 'unknown'), `${r.status} ${height(r)}`);
  // A box 18.75px wide holds AT id's widest piece in Chromium: no violation.
  const fits = boxes('.a{width:18.75px}', '<p class="a">AT id</p>', {'.a': 'AT id'});
  assert.ok(!fits.diagnostics.some(d => d.code === 'E_LAYOUT_CONTENT'), JSON.stringify(fits.diagnostics.map(d => d.code)));
});
// Found in review: the least intrinsic sizes must reach every output of the layout, not only the rows' block sizes.
test('a layout that takes a ranged intrinsic size is Unknown wherever the least gives another result', () => {
  // A :hover re-layout to min-content (id Hello's widest piece is a later one, up to a unit narrower in Chromium): .z moves
  // down in Chromium (72px to 96px); never verified as staying.
  const hover = boxes('.g{width:36.8125px}.g:hover{width:min-content}', '<div class="g"><p class="a">id Hello</p><p class="t">id AV</p></div><p class="z">z</p>', {'.a': 'id Hello', '.t': 'id AV', '.z': 'z'});
  assert.notEqual(hover.status, 'verified', JSON.stringify(hover.diagnostics.map(d => d.code)));
  // Inline bounds below a min-content column: .u in Chromium at 122px; no bound placed from the most alone.
  const r = analyzeHTML('<html lang="en"><body><div class="g"><p class="a">id Hello</p><p class="t">id AV</p><p class="s">Go <a class="u" href="#x">ok</a></p></div></body></html>', metrics.resolveOptions({
    name: 'P', viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
    css: '*{margin:0;padding:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400;font-size:16px;line-height:24px}.g{display:grid;grid-template-columns:min-content}',
    boxes: {'.a': {text: {font: roboto, content: 'id Hello', lang: 'en'}, wrap: 'normal'}, '.t': {text: {font: roboto, content: 'id AV', lang: 'en'}, wrap: 'normal'}, '.s': {text: {font: roboto, content: 'Go ok', lang: 'en', inline: {'.u': 'ok'}}, wrap: 'normal'}}}));
  for (const b of (r.inlineBounds ?? []).filter(b => b.box === '.u' && b.outer)) assert.equal(b.outer.blockStart.constant, '122');
  // The column's own width: Chromium's may be a unit less than the most, so it is not decided at the most.
  const a = r.sizes.find(s => s.box === '.a' && s.rect);
  assert.equal(a, undefined, JSON.stringify(a?.rect));
});
// Found in review: two auto columns share the free space equally, so each one's width moves by the other's min-content;
// lowering both alike left office red id's column at 43.875px, Chromium's is 43.859375px (16.3px, 91.28125px wide).
test('a share of free space between ranged texts is Unknown when some of them at their least move it', () => {
  const font = {...roboto, size: 16.3};
  const r = analyzeHTML('<html lang="en"><body><div class="g"><p class="a">office red id</p><p class="b">layout Ta AV</p></div></body></html>', metrics.resolveOptions({
    name: 'P', viewport: {min: 500, max: 500, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
    css: '*{margin:0;padding:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400;font-size:16.3px;line-height:24px}.g{display:grid;grid-template-columns:auto auto;width:91.28125px}',
    boxes: {'.a': {text: {font, content: 'office red id', lang: 'en'}, wrap: 'normal'}, '.b': {text: {font, content: 'layout Ta AV', lang: 'en'}, wrap: 'normal'}}}));
  for (const box of ['.a', '.b']) assert.equal(r.sizes.find(s => s.box === box && s.rect), undefined, box);
  assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_INTRINSIC' && d.box === '.a'));
});
// Contracts by hand (min-content 30px, a range down to 27px or 20px, one line from a given width) in auto columns, which
// share the free space equally: a column's width moves up with its own min-content and down with the others'.
const ranged = (step, low) => ({wrap: 'normal', minInlineSize: 30, maxInlineSize: 200, ...(low ? {intrinsicLow: {minInlineSize: low, maxInlineSize: 200}} : {}), intrinsicBlockSize: [{atLeastInlineSize: 0, blockSize: 48}, {atLeastInlineSize: step, blockSize: 24}]});
const columns = (n, boxes, more = {}) => analyzeHTML(`<html lang="en"><body><div class="g">${['a', 'b', 'c'].slice(0, n).map(k => `<p class="${k}">${k}</p>`).join('')}</div><p class="z">z</p></body></html>`, {
  name: 'P', viewport: {min: 500, max: 500, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  css: `*{margin:0;padding:0;box-sizing:border-box}body{font-size:16px;line-height:24px}.g{display:grid;grid-template-columns:${'auto '.repeat(n)};width:150px}`,
  boxes: {...boxes, '.z': {wrap: 'normal', minInlineSize: 1, maxInlineSize: 1, intrinsicBlockSize: 24}}, ...more});
test('a pair of texts at their least, the third at its most, is laid out too', () => {
  // .a is 50px wide at every corner tested one text at a time (48, 51, 51, 50 at all least), 52px with .b and .c at
  // their least alone: one line from 51.5px, so the row and .z move up 24px there.
  const r = columns(3, {'.a': ranged(51.5, 27), '.b': ranged(10, 27), '.c': ranged(10, 27)});
  assert.notEqual(r.status, 'verified');
  assert.equal(r.sizes.find(s => s.box === '.z' && s.rect), undefined);
  const at = columns(3, {'.a': ranged(51.5), '.b': {...ranged(10), minInlineSize: 27}, '.c': {...ranged(10), minInlineSize: 27}});
  assert.equal(at.sizes.find(s => s.box === '.z').rect.blockStart.constant, '24');
});
test('a box below two that step in opposite directions inside a range is Unknown though it is the same at both ends', () => {
  // .b's min-content anywhere from 20px to 30px: .z at 48px at both ends, 24px at 25px (both columns on one line).
  const at = b => columns(2, {'.a': ranged(77), '.b': {...ranged(72), minInlineSize: b}}).sizes.find(s => s.box === '.z').rect.blockStart.constant;
  assert.deepEqual([at(30), at(25), at(20)], ['48', '24', '48']);
  const r = columns(2, {'.a': ranged(77), '.b': ranged(72, 20)});
  assert.equal(r.sizes.find(s => s.box === '.z' && s.rect), undefined);
  assert.notEqual(r.status, 'verified');
});
test('the intrinsic sizes are exact where the fit rule is, else a range down to where the text surely does not fit', () => {
  const contract = (text, font = roboto) => metrics.resolveBoxes({'.t': {text: {font, content: text, lang: 'en'}, wrap: 'normal'}})['.t'];
  // Chromium (macOS and Linux): office 39.640625px both, office red id min 39.640625 max 83.28125, Hello world min
  // 39.484375 (world a unit less in the paragraph at 11px) max 80.265625.
  assert.deepEqual([contract('office').minInlineSize, contract('office').maxInlineSize, contract('office').intrinsicLow], [39.640625, 39.640625, undefined]);
  assert.deepEqual([contract('office red id').minInlineSize, contract('office red id').maxInlineSize], [39.640625, 83.28125]);
  const hello = contract('Hello world');
  assert.equal(hello.maxInlineSize, 80.265625);
  assert.equal(hello.minInlineSize - hello.intrinsicLow.minInlineSize, 1 / 64);
  // At a size the rule does not decide the range is wider.
  const odd = contract('office', {...roboto, size: 16.3});
  assert.ok(odd.intrinsicLow.minInlineSize < odd.minInlineSize && odd.intrinsicLow.maxInlineSize < odd.maxInlineSize);
});

// Found in review: element edges (spans, React's text children) split the text into items that each round on their own,
// a unit per character in the worst case measured (Linux: あい|うえ|おか|きく|けこ at 16px, 160px, fits from 160.140625px;
// Roboto 16px n<span>n</span>n… 110px from 110.0625px). With edges a line fits only from its bound plus a unit per
// character after its first.
test('with element edges a line fits only from its bound plus a unit per character after the first', () => {
  const text = 'あいうえおかきくけこ';
  assert.equal(lineCount(metrics.breakLines({font, text, lang: 'ja'}).profile, 160), 1);
  const edges = metrics.breakLines({font, text, lang: 'ja', edges: true}).profile;
  for (const w of [160, 160.015625, 160.125]) assert.notEqual(lineCount(edges, w), 1, String(w));
  assert.equal(lineCount(edges, 160.15625), 1);
  const {'.t': box} = metrics.resolveBoxes({'.t': {text: {font, content: text}, wrap: 'normal'}});
  assert.ok(box.edgeContract);
  // Text the exact rule does not decide and whose pairs do not kern carries it too (each item rounds on its own).
  const {'.t': other} = metrics.resolveBoxes({'.t': {text: {font: {...font, weight: 700}, content: 'ab日本語'}, wrap: 'normal'}});
  assert.ok(other.edgeContract);
});

// Found by fuzzing on Linux: in Noto Sans JP (1000 units per em) Linux sets each word and space of a line on its own,
// each rounded up: ド パン ハト 。 。 at 20px is 159.48px shaped, 159.53125px set, and fits from 159.515625px. A line
// with spaces gets two units of allowance per space and fits surely only from its bound.
test('in a font of 1000 units per em a line with spaces fits surely only from its bound, a unit per word wider', () => {
  const {profile} = metrics.breakLines({font: {...font, size: 20}, text: 'カード ショップ ごて パン 、 カード パン ハト 。 。', lang: 'ja'});
  for (const w of [159.46875, 159.5]) assert.notEqual(lineCount(profile, w), 3, String(w));
  assert.equal(lineCount(profile, 159.625), 3);
});

// Found by fuzzing (overflow-wrap: anywhere, Roboto 14px, 12.4375px): Chromium sets ABCD-1234 as A | B | C | D | -1 |
// 2 | 3 | 4 (a line starting at the hyphen, where the run was broken, has no break after it before a digit) and
// ABCD-cdef as A | B | C | D | - | c | d | ef. A line starting inside an unbreakable run takes its break opportunities
// from the text after its start.
test('overflow-wrap anywhere: a line starting where a run was broken breaks as if the text began there', () => {
  const at = (text, w) => lineCount(metrics.breakLines({font: {...roboto, size: 14}, text, lang: 'en', overflowWrap: 'anywhere'}).profile, w);
  assert.equal(at('ABCD-1234', 12.4375), 8);
  assert.equal(at('ABCD-cdef', 12.4375), 8);
});

// Found by fuzzing (overflow-wrap: anywhere, Roboto 15px, letter-spacing 1px): Chromium sets AVo, 29.92px with the
// letter-spacing after its o, in 28.90625px when the line breaks inside the word: the count there is Unknown.
test('overflow-wrap anywhere with letter-spacing: a line broken inside a word may be set without its last spacing', () => {
  const {profile} = metrics.breakLines({font: {...roboto, size: 15, letterSpacing: 1}, text: 'r.AVAVAAVAVo"Yo"TypeTeayThe', lang: 'en', overflowWrap: 'anywhere'});
  assert.notEqual(lineCount(profile, 28.90625), 11);
});

// Found in a second review of the corners (Chromium, macOS and Linux, --font-render-hinting=none).
// texts: {selector: [content, size, letterSpacing?]}
const sized = (css, html, texts, vw = 400, extra = {}) => analyzeHTML('<html lang="en"><body>' + html + '</body></html>', metrics.resolveOptions({
  name: 'P', viewport: {min: vw, max: vw, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], ...extra,
  css: '*{margin:0;padding:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400;font-size:16px;line-height:24px}' + css,
  boxes: Object.fromEntries(Object.entries(texts).map(([k, [v, size = 16, ls]]) => [k, {text: {font: {...roboto, size, ...(ls ? {letterSpacing: ls} : {})}, content: v, lang: 'en'}, wrap: 'normal'}]))}));
const rectOf = (r, box) => r.sizes.find(s => s.box === box && s.rect)?.rect;
test('a row whose height differs inside the ranges moves the rows above it under align-content: end', () => {
  // The row of cd cd (22px) is 48px tall at both corners of AT&T's (22.2px) min-content, 24px in Chromium, which puts
  // #x and #y at 232px, not 208px.
  const r = sized('.g{display:grid;grid-template-columns:min-content 1fr;width:106.6875px;height:300px;align-content:end}#x,#y{height:20px;width:10px}#y{justify-self:end}#r,#q{font-size:22px}#a{font-size:22.2px}',
    '<div class="g"><div id="x"></div><div id="y"></div><div id="r">cd cd</div><div id="q">cd cd</div><div id="a">AT&amp;T</div></div>', {'#a': ['AT&T', 22.2], '#r': ['cd cd', 22], '#q': ['cd cd', 22]});
  for (const box of ['#x', '#y']) assert.equal(rectOf(r, box), undefined, box);
});
test('a wrapping flex container whose items take a ranged size is Unknown', () => {
  // #f1 is 30.125px wide at both corners, 30px (macOS) or 30.03125px (Linux) in Chromium: where AT&T breaks onto the
  // next line moves it.
  const r = sized('.c{display:flex;flex-wrap:wrap;width:103.390625px;height:60px;align-items:flex-start;align-content:flex-start}#f0{flex:0 0 20px;height:10px}#f1{flex:1 0 30px;max-width:30.125px;height:10px}#a{flex:0 0 auto;font-size:22.2px}',
    '<div class="c"><div id="f0"></div><div id="f1"></div><div id="a">AT&amp;T</div></div>', {'#a': ['AT&T', 22.2]});
  assert.equal(rectOf(r, '#f1'), undefined);
  assert.notEqual(r.status, 'verified');
});
test('text whose edges change only its max-content width keeps the edge measurement: a box that is not one text node is decided', () => {
  // Today (To kerns) takes one line either way, 43.078125px alone and up to 44.046875px in items: the contract keeps the
  // edge measurement for its sizes, so a box with a comment in it is laid out from it instead of being Unknown.
  const c = metrics.resolveBoxes({'#t': {text: {font: roboto, content: 'Today', lang: 'en'}, wrap: 'normal'}})['#t'];
  assert.equal(c.textMetrics.kerning, true);
  assert.equal(c.edgeContract?.maxInlineSize, 44.046875);
  assert.deepEqual(c.edgeContract.intrinsicBlockSize, c.intrinsicBlockSize);
  const r = sized('#t{width:200px}', '<p id="t">Today<!-- a comment --></p>', {'#t': ['Today']});
  assert.deepEqual(r.diagnostics.filter(d => d.code === 'U_LAYOUT_TEXT_METRICS').map(d => d.message), []);
  assert.notEqual(rectOf(r, '#t'), undefined);
});
test('letter-spacing off the layout-unit grid keeps the intrinsic sizes a range', () => {
  // Ta To at -0.3px: max-content 37.4375px in Chromium, 37.421875px rounded up; PWFyeke-o-e at 13px, 0.3px: min-content
  // 59.078125px in Chromium. A box 50.421875px wide overflows with Wawwt o at -0.3px in Chromium.
  const c = (text, size, ls) => metrics.resolveBoxes({'.t': {text: {font: {...roboto, size, letterSpacing: ls}, content: text, lang: 'en'}, wrap: 'normal'}})['.t'];
  const ta = c('Ta To', 16, -0.3), pw = c('PWFyeke-o-e', 13, 0.3);
  assert.ok((ta.intrinsicLow?.maxInlineSize ?? ta.maxInlineSize) <= 37.4375 && ta.maxInlineSize >= 37.4375, JSON.stringify([ta.maxInlineSize, ta.intrinsicLow]));
  assert.ok((pw.intrinsicLow?.minInlineSize ?? pw.minInlineSize) <= 59.078125 && pw.minInlineSize >= 59.078125, JSON.stringify([pw.minInlineSize, pw.intrinsicLow]));
  assert.notEqual(sized('#a{width:50.421875px;letter-spacing:-0.3px}', '<div id="a">Wawwt o</div>', {'#a': ['Wawwt o', 16, -0.3]}).status, 'verified');
});
test('a finding on a box that differs between the corners is Unknown, not decided from the most', () => {
  // A 10px-tall box under AT&T (22.2px) in a min-content column: Unknown with the column (its overflow is not decided).
  const r = sized('.g{display:grid;grid-template-columns:min-content 1fr;width:200px}#a{font-size:22.2px;height:10px}', '<div class="g"><div id="a">AT&amp;T</div><div id="b">x</div></div>', {'#a': ['AT&T', 22.2], '#b': ['x']});
  assert.ok(!r.diagnostics.some(d => d.severity === 'error') && r.status === 'unknown', JSON.stringify(r.diagnostics.map(d => d.code)));
  // Found in review: .x (flex: 1 in a 92px column under a grid row that is 48px at both corners, 24px between them, and
  // moved sideways by an outer AT&T) has no overflow in Chromium; at the most it was 20px for 24px of text.
  const x = sized('.a{font-size:22.2px}.o{display:flex;align-items:flex-start}.F{flex:none;display:flex;flex-direction:column;width:88.265625px;height:92px}.G{display:grid;grid-template-columns:min-content 1fr;align-items:start;flex:none}.c{padding-right:14.03125px}.x{flex:1 1 0;min-height:0}',
    '<div class="o"><div class="a">AT&amp;T</div><div class="F"><div class="G"><div class="c">ab ab</div><div class="d">b b b</div><div class="a">AT&amp;T</div></div><div class="x">x</div></div></div>', {'.a': ['AT&T', 22.2], '.c': ['ab ab'], '.d': ['b b b'], '.x': ['x']});
  assert.ok(!x.diagnostics.some(d => d.severity === 'error'), JSON.stringify(x.diagnostics.filter(d => d.severity === 'error').map(d => [d.code, d.box, d.axis])));
  // Found in review: a flex row calc(100vw - 346.609375px) wide with AT&T in it, over viewports 390..410px: the region
  // where it overflows moves with AT&T's width (no overflow at 400px in Chromium), so no region of it is decided.
  const f = analyzeHTML('<html lang="en"><body><div class="f"><div class="a">AT&amp;T</div></div></body></html>', metrics.resolveOptions({name: 'P', viewport: {min: 390, max: 410, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
    css: '*{margin:0;padding:0;box-sizing:border-box}body{font-family:Roboto;font-weight:400;font-size:16px;line-height:24px}.f{display:flex;width:calc(100vw - 346.609375px)}.a{flex:none;font-size:22.2px}',
    boxes: {'.a': {text: {font: {...roboto, size: 22.2}, content: 'AT&T', lang: 'en'}, wrap: 'normal'}}}));
  assert.ok(!f.diagnostics.some(d => d.severity === 'error'), JSON.stringify(f.diagnostics.filter(d => d.severity === 'error').map(d => [d.code, d.range])));
  // A hover shift by AT&T id's min-content (38.171875px in Chromium, 38.484375px at the most) is Unknown.
  const hover = sized('.c{display:grid;grid-template-columns:100%;width:62.109375px}.c:hover{grid-template-columns:min-content 1fr}#t{font-size:22px}', '<div class="c"><div id="a">AT&amp;T id</div><div id="t">cd cd</div></div>', {'#a': ['AT&T id'], '#t': ['cd cd', 22]});
  assert.ok(!hover.diagnostics.some(d => d.code === 'E_LAYOUT_HOVER_SHIFT') && hover.status === 'unknown', JSON.stringify(hover.diagnostics.map(d => d.code)));
});
test('a report that also gives the texts\' fonts (reportTextFonts) keeps every check of the intrinsic sizes', () => {
  const r = columns(2, {'.a': ranged(77), '.b': ranged(72, 20)}, {reportTextFonts: true});
  assert.ok(r.textFonts);
  assert.equal(r.sizes.find(s => s.box === '.z' && s.rect), undefined);
  assert.notEqual(r.status, 'verified');
});
