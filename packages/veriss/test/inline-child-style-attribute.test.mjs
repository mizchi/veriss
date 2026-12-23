// A style attribute on an inline element inside text (a span in a p) is checked like a rule that selects it: inline box
// edges, a changed font, a display or a position change the line, which the text's measured size does not count, so
// they are Unknown there as they are through a class (U_LAYOUT_INLINE). The attribute was dropped for inline children
// once (only block-level boxes were read for it), and the text was verified at the height of the unstyled run.
// Measured in Chromium, Firefox and WebKit (e2e/layout-inline-style-attribute.spec.mjs).
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeHTML, htmlBoxTree} from '../src/html.mjs';
import {loadTextMetrics} from '../src/text-node.mjs';
import {analyzeLayout} from '../src/index.mjs';

const fixture = name => fileURLToPath(new URL(`../text-metrics/fixtures/${name}`, import.meta.url));
const metrics = await loadTextMetrics({fonts: {NotoJP: {file: fixture('japanese-variable.ttf')}, Roboto: {file: fixture('roboto-variable.ttf')}}});
const font = {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400};
const T = '日日日日日日';
const reset = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}body{font-family:NotoJP;font-weight:400;font-size:16px;line-height:24px}.t{width:33px}';
const run = (inner, css = '', content = T) => analyzeHTML(`<html lang="ja"><body><p class="t">${inner}</p></body></html>`,
  metrics.resolveOptions({name: 'P', css: reset + css, viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, boxes: {'.t': {text: {font, content}, wrap: 'normal'}}}));
const reasons = r => r.diagnostics.filter(d => d.severity === 'unknown').map(d => `${d.code}: ${d.message}`);
const unknown = (r, re) => { assert.equal(r.status, 'unknown', JSON.stringify(reasons(r))); assert.ok(reasons(r).some(m => re.test(m)), JSON.stringify(reasons(r))); };
const height = r => { const row = r.sizes.find(s => s.box === '.t'); const v = t => Number(String(t).split('/').map(Number).reduce((a, b) => a / b)); return v(row.blockSize.constant); };

test('a style attribute on an inline child is Unknown where the same declarations through a class are', () => {
  for (const [declarations, re] of [
    ['padding-left:2px', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text has horizontal padding-left/],
    ['margin-left:2px', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text has horizontal margin-left/],
    ['border-right:3px solid', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text has horizontal border-right/],
    ['font-size:30px', /U_LAYOUT_INLINE: (?:span@\S+|\.s) changes the font inside text/],
    ['font-family:serif', /U_LAYOUT_INLINE: (?:span@\S+|\.s) changes the font inside text/],
    ['font-weight:700', /U_LAYOUT_INLINE: (?:span@\S+|\.s) changes the font inside text/],
    ['line-height:40px', /U_LAYOUT_INLINE: (?:span@\S+|\.s) changes the font inside text/],
    ['letter-spacing:2px', /U_LAYOUT_INLINE: (?:span@\S+|\.s) changes the font inside text/],
    ['vertical-align:super', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text has vertical-align: super/],
    ['display:block', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text must stay display: inline/],
    ['display:inline-block', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text must stay display: inline/],
    ['position:absolute', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text must stay display: inline/],
    ['float:left', /U_LAYOUT_INLINE: (?:span@\S+|\.s) inside text must stay display: inline/],
  ]) {
    unknown(run(`日日日<span style="${declarations}">日</span>日日`), re);
    // The control: the same declarations through a class.
    unknown(run('日日日<span class="s">日</span>日日', `.s{${declarations}}`), re);
  }
});

test('a style attribute on an inline child beats the class rule, as in the cascade', () => {
  // The class sets edges the contract does not measure; the attribute takes them away again.
  assert.equal(run('日日日<span class="s" style="padding-left:0">日</span>日日', '.s{padding-left:2px}').status, 'verified');
  unknown(run('日日日<span class="s" style="padding-left:2px">日</span>日日', '.s{padding-left:0}'), /horizontal padding-left/);
  // An author !important beats the attribute's normal declaration.
  assert.equal(run('日日日<span class="s" style="padding-left:2px">日</span>日日', '.s{padding-left:0 !important}').status, 'verified');
});

test('a style attribute that leaves the line alone keeps the text verified at the browser\'s height', () => {
  // Three lines of two characters at 33px (Chromium, Firefox and WebKit: 72px).
  for (const declarations of ['color:red', 'background:#eee', 'text-decoration:underline', 'padding-top:4px', 'margin-top:9px', 'width:100px', '']) {
    const r = run(`日日日<span style="${declarations}">日</span>日日`);
    assert.equal(r.status, 'verified', `${declarations}: ${JSON.stringify(reasons(r))}`);
    assert.equal(height(r), 72, declarations);
  }
});

test('a text contract that measured the attribute\'s edges accepts them', () => {
  const r = analyzeHTML(`<html lang="ja"><body><p class="t">日日日<span class="s" style="padding-left:2px">本</span>日日</p></body></html>`,
    metrics.resolveOptions({name: 'P', css: reset, viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, boxes: {'.t': {text: {font, content: '日日日本日日', inline: {'.s': {text: '本', edges: [0, 2, 0, 0]}}}, wrap: 'normal'}}}));
  assert.equal(r.status, 'verified', JSON.stringify(reasons(r)));
  assert.equal(height(r), 96);
});

test('an inline child\'s attribute that is not static (an adapter\'s placeholder) is Unknown', () => {
  const {tree} = htmlBoxTree('<p class="t">日日日<span>日</span>日日</p>');
  tree.children[0].inlineStyle = 'dynamic';
  const r = analyzeLayout(tree, metrics.resolveOptions({name: 'P', css: reset, viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, boxes: {'.t': {text: {font, content: T}, wrap: 'normal'}}}));
  unknown(r, /U_LAYOUT_CSS: span@.*a dynamic style attribute/);
});

test('an inline child that changes how the text breaks or is shaped is Unknown (by a class or by its style attribute)', () => {
  // Measured (Chromium, Firefox, WebKit): each of these on a span changes where the text's lines break, which the text
  // measured as one run under the paragraph's values does not count.
  for (const declarations of ['white-space:nowrap', 'white-space:pre', 'white-space:pre-wrap', 'white-space:break-spaces', 'text-wrap-mode:nowrap', 'text-wrap:nowrap',
    'word-break:break-all', 'overflow-wrap:anywhere', 'overflow-wrap:break-word', 'hyphens:auto', 'writing-mode:vertical-rl', 'font-variant:small-caps', 'font-stretch:50%', 'font-kerning:none', 'tab-size:20']) {
    unknown(run(`日日日<span style="${declarations}">日</span>日日`), /U_LAYOUT_INLINE: span@\S+ inside text sets .*line breaking or shaping|U_LAYOUT_CSS: Unsupported/);
    unknown(run('日日日<span class="s">日</span>日日', `.s{${declarations}}`), /U_LAYOUT_INLINE: \.s inside text sets .*line breaking or shaping|U_LAYOUT_CSS: Unsupported/);
  }
  // The paragraph's own values, inherited or written again on the span, change nothing.
  for (const declarations of ['white-space:normal', 'word-break:normal', 'overflow-wrap:normal', 'hyphens:manual', 'writing-mode:horizontal-tb', 'font-variant:normal', 'font-stretch:100%', 'direction:ltr', 'visibility:hidden', 'text-align:right'])
    assert.equal(run(`日日日<span style="${declarations}">日</span>日日`).status, 'verified', declarations);
  // Set on the paragraph, they reach the span by inheritance: not a change inside the text.
  assert.notEqual(reasons(run('日日日<span>日</span>日日', '.t{word-break:break-all}')).some(m => /inside text sets/.test(m)), true);
});

// A hidden inline element (display: none: the hidden attribute, a class, a style attribute) takes its text out of the
// paragraph. A text contract measures the text it is given, so it holds only where that text is what is rendered:
// with the hidden element's text in it the paragraph was verified at a height the browser does not have (81px wide,
// six ideographs with one hidden: 48px claimed, 24px in Chromium).
const wide = (inner, css, content) => analyzeHTML(`<html lang="ja"><body><p class="t">${inner}</p></body></html>`,
  metrics.resolveOptions({name: 'P', css: reset + '.t{width:81px}' + css, viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, boxes: {'.t': {text: {font, content}, wrap: 'normal'}}}));

test('a hidden inline child is Unknown unless the contract measured the text that is rendered', () => {
  for (const [inner, css] of [
    ['日日日<span hidden>日</span>日日', ''],
    ['日日日<span class="h">日</span>日日', '.h{display:none}'],
    ['日日日<span style="display:none">日</span>日日', ''],
  ]) {
    // The contract holds the hidden text: Unknown.
    unknown(wide(inner, css, '日日日日日日'), /display: none/);
    // The contract holds the rendered text: verified, one line (the browser's 24px).
    const r = wide(inner, css, '日日日日日');
    assert.equal(r.status, 'verified', `${inner} ${css}: ${JSON.stringify(reasons(r))}`);
    assert.equal(height(r), 24, inner);
  }
  // Nested (the text of a span inside a span, which is Unknown for its structure anyway).
  assert.equal(wide('日日<span>日<span class="h">日</span></span>日日', '.h{display:none}', '日日日日日日').status, 'unknown');
  // Whitespace collapses across the hidden element as in the browser.
  const latin = (inner, content) => analyzeHTML(`<html lang="en"><body><p class="t">${inner}</p></body></html>`,
    metrics.resolveOptions({name: 'P', css: reset + '.t{width:200px}', viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, boxes: {'.t': {text: {font, content}, wrap: 'normal'}}}));
  assert.equal(latin('日 <span hidden>本</span> 日', '日 日').status, 'verified');
  unknown(latin('日 <span hidden>本</span> 日', '日日'), /display: none/);
  unknown(latin('日<span hidden>本</span>日', '日 日'), /display: none/);
});

test('an inline child hidden at some widths only is Unknown (one contract cannot hold both texts)', () => {
  const r = analyzeHTML('<html lang="ja"><body><p class="t">日日日<span class="h">日</span>日日</p></body></html>',
    metrics.resolveOptions({name: 'P', css: reset + '.t{width:81px}@media (min-width:500px){.h{display:none}}', viewport: {min: 300, max: 800, height: {min: 600, max: 600}}, boxes: {'.t': {text: {font, content: '日日日日日'}, wrap: 'normal'}}}));
  unknown(r, /display: none/);
});

test('visibility: hidden keeps the text\'s space (verified with the whole text); display: contents stays Unknown', () => {
  const r = wide('日日日<span style="visibility:hidden">日</span>日日', '', '日日日日日日');
  assert.equal(r.status, 'verified', JSON.stringify(reasons(r)));
  assert.equal(height(r), 48);
  unknown(wide('日日日<span style="display:contents">日</span>日日', '', '日日日日日日'), /U_LAYOUT_INLINE/);
});

// The runs (DOM order of text and elements) keep white space for the rendered text above; they must not change what
// else reads them. HTML collapses only [\t\n\r ] (a no-break space or an ideographic space is text), and a list whose
// items are separated by white space and comments stays within the box tree's limits.
test('runs: a no-break or ideographic space between a cell\'s blocks is still a text run; comment-split white space stays one run', () => {
  const css = reset + '.t{table-layout:fixed;inline-size:300px;border-spacing:0}td{padding:0;vertical-align:top}.k{block-size:30px;display:block}';
  const runContract = T => ({text: {font, content: T}, wrap: 'normal'});
  for (const space of ['&nbsp;', '　']) {
    const r = analyzeHTML(`<html lang="ja"><body><table class="t"><tbody><tr><td class="c">日日<div class="k"></div>${space}<div class="k"></div>日日</td><td></td></tr></tbody></table></body></html>`,
      metrics.resolveOptions({name: 'P', css, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, boxes: {'.c': {textRuns: [runContract('日日'), runContract('日日')]}}}));
    // Three anonymous text blocks (the space is one), not the two the contract gives: Unknown, as on main.
    assert.equal(r.status, 'unknown', `${space}: ${JSON.stringify(reasons(r))}`);
  }
  const {tree} = htmlBoxTree('<p class="t">日 <!--a--> <!--b-->\n<span>本</span> <!--c--> 日</p>');
  assert.deepEqual(tree.runs, ['日 ', 0, '  日']);
  // 1400 items, each followed by white space split by a comment: analysed (as on main), not a runs-limit error.
  const items = Array.from({length: 1400}, () => '<li>i</li> <!--c-->').join('\n');
  assert.doesNotThrow(() => analyzeHTML(`<html><body><ul class="l">\n${items}\n</ul></body></html>`, {name: 'x', css: 'ul{margin:0;padding:0}', viewport: {min: 300, max: 400}}));
});

test('the rendered text keeps the white space between elements nested in the text (an inline element with no text of its own)', () => {
  const rob = {family: 'Roboto', size: 16, lineHeight: 24, weight: 400};
  const html = '<p class="t">ab <span hidden>x</span><span><span>cdef</span> <span>ghij</span></span></p>';
  const run = (content, tree) => (tree ? analyzeLayout : analyzeHTML)(tree ?? `<html lang="en"><body>${html}</body></html>`,
    metrics.resolveOptions({name: 'P', css: reset + 'body{font-family:Roboto}.t{width:80px}', viewport: {min: 300, max: 300, height: {min: 600, max: 600}}, boxes: {'.t': {text: {font: rob, content}, wrap: 'normal'}}}));
  assert.deepEqual(htmlBoxTree(html).tree.children[1].runs, [0, ' ', 1]);
  // Two elements with nothing between them: '' (no white space), not a missing record.
  assert.deepEqual(htmlBoxTree(html).tree.runs, ['ab ', 0, '', 1]);
  // Without the space the contract measures one line; Chromium and Firefox lay out two (48px).
  unknown(run('ab cdefghij'), /display: none/);
  const r = run('ab cdef ghij');
  assert.equal(r.status, 'verified', JSON.stringify(reasons(r)));
  assert.equal(height(r), 48);
  // A box tree whose runs give two elements with nothing between them (white space not recorded): not known.
  const {tree} = htmlBoxTree(`<html lang="en"><body>${html}</body></html>`);
  tree.children[0].children[0].children[1].runs = [0, 1];
  unknown(run('ab cdef ghij', tree), /not known/);
});
