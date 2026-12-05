import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML} from '../src/html.mjs';
import {analyzeLayout} from '../src/index.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';

// Chromium shapes a paragraph's script run as a whole and picks a line's end from those glyph positions. A glyph
// carries the kerning toward the next glyph in its advance (HarfBuzz), so a line that ends inside a kerning pair is
// as wide as its own glyphs plus that pair's kerning when Chromium decides whether it fits. Measured in Chromium:
// - plain text: positive kerning at the break counts (Noto Sans JP kerns 46 kana pairs at a break opportunity: パン
//   and バン +0.05em, くみ +0.04em; Roboto none in ASCII): 日日パン日日 at 16px takes 3 lines in 48.4px. Negative
//   kerning toward the next character does not (Chromium reshapes the line: 日日ど|ご日 at 22px does not fit 65.5px),
//   but negative kerning toward a hanging trailing space does (Roboto T␠ −0.02em: T T T T takes 3 lines in 22.2px,
//   T␠T on the first, which does not fit without that kerning);
// - with element edges inside the text (span, link, generated content) Chromium may fit a line without the kerning
//   across an edge: at the break (日日<span>パン</span>日日 takes 2 lines in 48.5px) or inside the line (すてきなごてんで
//   <span>ぜて</span>っの… at 20px breaks before の in 60.27px, losing て→っ −0.03em). The rendered line keeps its
//   kerning. The contract has an edgeContract for that case, where each line lies between losing every negative and
//   every positive kerning in it.
const fixture = name => fileURLToPath(new URL(`../text-metrics/fixtures/${name}`, import.meta.url));
const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture('japanese-variable.ttf')}, Roboto: {file: fixture('roboto-variable.ttf')}}});
const jp = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
const ro = {family: 'Roboto', size: 16, lineHeight: 24, weight: 400};
const width = text => metrics.measureText({font: jp, text, lang: 'ja'}).width;
const lineCount = (profile, w) => profile.filter(entry => entry.atLeastInlineSize <= w).at(-1).lines;

test('plain text: a line ending inside a positive kerning pair needs room for the kerning, as in Chromium', () => {
  const kerning = width('パン') - width('パ') - width('ン');
  assert.ok(kerning > 0.7, String(kerning)); // +0.05em at 16px
  for (const lang of ['ja', undefined]) {
    const {profile, kerning: kerns} = metrics.breakLines({font: jp, text: '日日パン日日', lang});
    assert.equal(kerns, true);
    // Chromium: 日日 / パン日 / 日 at 48.4px and 48.7px (日日パ is 48px alone, 48.8px kerned), 日日パ / ン日日 at 48.9px.
    for (const [w, lines] of [[47.9, 3], [48.4, 3], [48.7, 3], [48.9, 2]]) assert.equal(lineCount(profile, w), lines, `${w} ${lang}`);
  }
  // どカ / ごて / ちご at 22px (ご kerns +0.01em toward て).
  assert.equal(lineCount(metrics.breakLines({font: {...jp, size: 22}, text: 'どカごてちご', lang: 'ja'}).profile, 66.15), 3);
});

test('plain text: kerning toward a hanging trailing space counts only for text-align start, so the count is not known', () => {
  // Chromium: T T / T / T in 22.2px with text-align start or left (the first line 22.125px with T␠ kerned −0.02em); one
  // line more with right, center, end or justify. The contract does not know the alignment.
  assert.equal(lineCount(metrics.breakLines({font: ro, text: 'T T T T', lang: 'en'}).profile, 22.2), null);
  assert.equal(lineCount(metrics.breakLines({font: ro, text: 'TT AT We TT We', lang: 'en'}).profile, 41.78125), null);
  // Away from that window every alignment agrees.
  assert.equal(lineCount(metrics.breakLines({font: ro, text: 'T T T T', lang: 'en'}).profile, 30), 2);
});

const roPage = (align, text, w) => analyzeHTML(`<html lang="en"><body><p class="t">${text}</p></body></html>`, metrics.resolveOptions({
  name: 'Case', css: `*{margin:0;padding:0;box-sizing:border-box}body{font-family:Roboto;font-size:16px;line-height:24px}.t{width:${w}px;text-align:${align}}`,
  viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
  boxes: {'.t': {text: {font: ro, content: text}, wrap: 'normal'}},
}));
test('a box claims Chromium\'s height or none whatever its text-align, where kerning toward a hanging space decides', () => {
  // Chromium: [start, others] heights.
  for (const [text, w, start, others] of [['T T T T', 22.2, 72, 96], ['TT AT We TT We', 41.78125, 96, 120]]) {
    for (const align of ['start', 'left', 'right', 'center', 'end', 'justify']) {
      const report = roPage(align, text, w), row = report.sizes.find(s => s.box === '.t' && s.rect);
      const h = report.status === 'verified' ? Number(row.rect.blockSize.constant) : null;
      assert.ok(h === null || h === (['start', 'left'].includes(align) ? start : others), `${text} ${align}: ${h}`);
    }
  }
});

test('with element edges: no line count where Chromium may or may not count a kerning across an edge', () => {
  const edges = metrics.breakLines({font: jp, text: '日日パン日日', lang: 'ja', edges: true}).profile;
  for (const [w, lines] of [[47.9, 3], [48.4, null], [48.7, null], [48.9, 2]]) assert.equal(lineCount(edges, w), lines, String(w));
  // Kerning lost inside the line: Chromium 8 lines with <span>ぜて</span> in 60.265625px, 7 without.
  const text = 'すてきなごてんでぜてっのハトがパトトー', font = {...jp, size: 20};
  assert.equal(lineCount(metrics.breakLines({font, text, lang: 'ja'}).profile, 60.265625), 7);
  assert.equal(lineCount(metrics.breakLines({font, text, lang: 'ja', edges: true}).profile, 60.265625), null);
  // Text whose pairs do not kern breaks the same either way where both give a count; with edges a line fits only from
  // its bound, as each item snaps on its own (Linux: ン<span>ち</span>ン at 16px fits from 48.03125px).
  const plain = metrics.breakLines({font: jp, text: 'ンちン', lang: 'ja'}), split = metrics.breakLines({font: jp, text: 'ンちン', lang: 'ja', edges: true});
  assert.equal(plain.kerning, false);
  assert.equal(plain.fitted, true);
  assert.equal(lineCount(plain.profile, 48), 1);
  assert.equal(lineCount(split.profile, 48), null);
  assert.equal(lineCount(split.profile, 48.078125), 1);
  for (let w = 8; w < 52; w += 1 / 64) if (lineCount(split.profile, w) !== null) assert.equal(lineCount(split.profile, w), lineCount(plain.profile, w), String(w));
});

test('a text contract carries the edge measurement where its pairs kern or the exact rule fits a line below its bound', () => {
  const {'.t': kerned} = metrics.resolveBoxes({'.t': {text: {font: jp, content: '日日パン日日'}, wrap: 'normal'}});
  assert.equal(kerned.textMetrics.kerning, true);
  assert.equal(kerned.edgeContract.textMetrics.text, '日日パン日日');
  assert.ok(kerned.edgeContract.intrinsicBlockSize.some(e => e.blockSize === null));
  const {'.t': flat} = metrics.resolveBoxes({'.t': {text: {font: jp, content: 'ンちン'}, wrap: 'normal'}});
  assert.equal(flat.textMetrics.kerning, false);
  assert.ok(flat.edgeContract.intrinsicBlockSize.some(e => e.blockSize === null));
});

const css = w => `*{margin:0;padding:0;box-sizing:border-box}body{font-family:NotoJP;font-size:16px;line-height:24px}.t{width:${w}px}`;
const options = (w, boxes) => ({name: 'Case', css: css(w), viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], boxes});
const page = (body, w, boxes = {'.t': {text: {font: jp, content: '日日パン日日'}, wrap: 'normal'}}) => analyzeHTML(`<html lang="ja"><body>${body}</body></html>`, metrics.resolveOptions(options(w, boxes)));
const height = report => { const row = report.sizes.find(s => s.box === '.t' && s.rect); return report.status === 'verified' ? Number(row.rect.blockSize.constant) : null; };

test('the analysis takes the edge measurement for text with inline elements, and claims Chromium\'s height or none', () => {
  assert.equal(height(page('<p class="t">日日パン日日</p>', 48.5)), 72); // Chromium: 72px
  // Chromium: 48px with the pair in a span or a link; the model may not claim 72px.
  for (const body of ['<p class="t">日日<span>パン</span>日日</p>', '<p class="t">日日<a href="#">パン</a>日日</p>', '<p class="t">日日<span></span>パン日日</p>']) assert.equal(height(page(body, 48.5)), null, body);
  assert.equal(height(page('<p class="t">日日<span>パン</span>日日</p>', 49)), 48); // both readings fit: decided
  // Text of several text nodes (split by a comment, as React renders adjacent text children): Chromium 48px.
  assert.equal(height(page('<p class="t">日日<!---->パン日日</p>', 48.5)), null);
  assert.equal(height(page('<p class="t">日日<!---->パン日日</p>', 49)), 48);
  // Only one text node with no other child is taken as one item (Chromium gives 72px here, the model none).
  assert.equal(height(page('<p class="t"><!---->日日パン日日<!----></p>', 48.5)), null);
  // Declared inline pieces too.
  assert.equal(height(page('<p class="t">日日<span class="s">パン</span>日日</p>', 48.5, {'.t': {text: {font: jp, content: '日日パン日日', inline: {'.s': 'パン'}}, wrap: 'normal'}})), null);
  // Generated text (withGeneratedText) is an item of its own.
  const generated = metrics.withGeneratedText(o => analyzeHTML('<html lang="ja"><body><p class="t">日パン日日</p></body></html>', o), {...options(48.5, {'.t': {text: {font: jp, content: '日パン日日'}, wrap: 'normal'}}), css: `${css(48.5)}.t::before{content:"日"}`});
  assert.equal(height(generated), null);
});

test('the plain measurement is taken only for text known to be one text node; anything else takes the edge one', () => {
  // Chromium at 48.5px: 日日パン日日 as one text node 72px; split into items (by a comment, a framework's anchors, an
  // element) 48px. Only markup veriss parsed as written, with the text the element's only child, is known to be one.
  assert.equal(height(page('<p class="t">日日パン日日</p>', 48.5)), 72);
  // The same markup as an adapter's expansion (Vue renders a v-if as 日日<!--[-->パン<!--]-->日日, Svelte {#if} with
  // its anchors, React a .map of strings as separate text nodes): not known.
  const expanded = analyzeHTML('<html lang="ja"><body><p class="t">日日パン日日</p></body></html>', {...metrics.resolveOptions(options(48.5, {'.t': {text: {font: jp, content: '日日パン日日'}, wrap: 'normal'}})), expandedMarkup: true});
  assert.equal(height(expanded), null);
  assert.equal(height(analyzeHTML('<html lang="ja"><body><p class="t">日日パン日日</p></body></html>', {...metrics.resolveOptions(options(49, {'.t': {text: {font: jp, content: '日日パン日日'}, wrap: 'normal'}})), expandedMarkup: true})), 48);
  // A box tree given as input: not known either.
  const {'.t': contract} = metrics.resolveBoxes({'.t': {text: {font: jp, content: '日日パン日日'}, wrap: 'normal'}});
  const tree = {tag: 'main', lang: 'ja', classes: ['row'], children: [{tag: 'p', classes: ['t'], text: true}]};
  const layout = oneTextNode => analyzeLayout({...tree, children: [{...tree.children[0], ...(oneTextNode ? {oneTextNode} : {})}]}, {name: 'Case', css: 'main{display:grid;grid-template-columns:48.5px}.t{font-family:NotoJP;font-size:16px;line-height:24px;margin:0}',
    viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], ancestors: [{tag: 'html'}], boxes: {'.t': contract}});
  assert.equal(layout(false).status, 'unknown');
  // (Its caller may state that the text is one text node.)
  assert.equal(layout(true).sizes.find(s => s.box === '.t').blockSize.constant, '72');
});

test('a table cell\'s text runs take the edge measurement, also when a comment splits a run', () => {
  // Chromium at 48.5px: the cell's run 日日<!---->パン日日 takes 2 lines (48px), 日日パン日日 3.
  for (const body of ['日日<!---->パン日日', '日日パン日日']) {
    const report = analyzeHTML(`<html lang="ja"><body><table><tbody><tr><td class="c">${body}<div class="d"></div></td></tr></tbody></table></body></html>`, metrics.resolveOptions({
      name: 'Case', css: '*{margin:0;padding:0}body{font-family:NotoJP;font-size:16px;line-height:24px}table{border-collapse:collapse;table-layout:fixed;width:48.5px}td{width:48.5px}.d{height:0}', viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
      boxes: {'.c': {textRuns: [{text: {font: jp, content: '日日パン日日'}, wrap: 'normal'}]}},
    }));
    const row = report.sizes.find(s => s.box === '.c' && s.rect);
    assert.ok(report.status !== 'verified' || Number(row.rect.blockSize.constant) !== 72, `${body}: ${JSON.stringify(row?.rect.blockSize)}`);
  }
});

test('a comment between text nodes keeps them one text run of a table cell', () => {
  const report = analyzeHTML('<html lang="ja"><body><table><tr><td class="c">日日<!---->パン<div class="d"></div></td></tr></table></body></html>', metrics.resolveOptions({
    name: 'Case', css: '*{margin:0;padding:0}body{font-family:NotoJP;font-size:16px;line-height:24px}.d{height:10px}', viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
    boxes: {'.c': {textRuns: [{text: {font: jp, content: '日日パン'}, wrap: 'nowrap'}]}},
  }));
  assert.ok(!report.diagnostics.some(d => /anonymous text block/.test(d.message)), JSON.stringify(report.diagnostics.map(d => d.message)));
});

test('resolving a kerned wrapping text reuses its shaping across readings (time budget)', () => {
  const text = '日本のパンとくみの話。ゴスススとバンのパンくみ。パンパン日日。すてきなごてんでぜてっのハトがパトトー'.repeat(2);
  const start = performance.now();
  const {'.t': resolved} = metrics.resolveBoxes({'.t': {text: {font: {...jp, size: 17}, content: text}, wrap: 'normal'}});
  assert.ok(resolved.edgeContract);
  assert.ok(performance.now() - start < 3000, `${performance.now() - start}ms`); // 08f74919: ~12s; main (no edge contract): ~3s
});

test('a contract measured before kerning was recorded is not used for text with inline elements', () => {
  const {'.t': resolved} = metrics.resolveBoxes({'.t': {text: {font: jp, content: '日日パン日日'}, wrap: 'normal'}});
  const {edgeContract, ...old} = resolved, {kerning, ...oldMetrics} = old.textMetrics;
  const report = analyzeHTML('<html lang="ja"><body><p class="t">日日<span>パン</span>日日</p></body></html>', options(49, {'.t': {...old, textMetrics: oldMetrics}}));
  assert.ok(report.diagnostics.some(d => d.severity === 'unknown' && /resolve it again/.test(d.message)));
  assert.throws(() => analyzeHTML('<html lang="ja"><body><p class="t">日本</p></body></html>', options(49, {'.t': {...resolved, edgeContract: {...edgeContract, textMetrics: {...edgeContract.textMetrics, text: 'x'}}}})), /Invalid edgeContract/);
});

// The reviewer's string: Chromium, Firefox and WebKit set it in 5 lines at 80px (every line but the last exactly
// 80px wide). The model's bound adds the rounding allowance to each line, so no 5-character line fits 80px and it
// claims 6 lines. That is the exact-fit rule (a line whose shaped width lies within the allowance of the box), fixed on
// its own branch (feat/exact-fit-width); this records the case.
test('a line exactly as wide as the box is not claimed to wrap (exact fit)', {todo: 'exact fit: feat/exact-fit-width'}, () => {
  const {profile} = metrics.breakLines({font: jp, text: '日本語のテキスト幅検査。折り返しを確認します。', lang: 'ja'});
  for (const w of [64, 80, 96]) assert.ok([null, {64: 6, 80: 5, 96: 4}[w]].includes(lineCount(profile, w)), `${w}: ${lineCount(profile, w)}`);
});
