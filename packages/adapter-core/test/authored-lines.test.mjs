import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {analyzeStates} from '../src/index.mjs';
import {loadTextMetrics} from '../../veriss/src/text-node.mjs';

// lines: N on wrapping dynamic text bounded by max-length: every string of the domain takes at most N lines. For 20
// printable characters of Roboto 16px (overflow-wrap: anywhere), measured with the font file: some string takes 3 or
// more lines below 258.578125px, every one takes at most 2 from 280.03125px, and in between it is not decided.
const file = fileURLToPath(new URL('../../veriss/text-metrics/fixtures/roboto-variable.ttf', import.meta.url));
const fonts = {Roboto: {file}};
const pageCSS = '*{box-sizing:border-box;margin:0}span{display:block}';
const viewport = {min: 320, max: 800, height: {min: 600, max: 900}};
const title = (width, {css = 'min-height:48px', lines = 2, wrap = 'anywhere'} = {}) => analyzeStates({
  states: [{html: `<div class="c"><span class="t" data-veriss="max-length: 20; lines: ${lines}">Hello …</span><p class="after"></p></div>`, choices: {}}],
  css: `.c{display:grid;grid-template-columns:${width}px}.t{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#000;overflow-wrap:${wrap};${css}}.after{height:10px}`,
}, {pageCSS, viewport, assumeText: true, textMetrics, fonts});
let textMetrics;
test.before(async () => { textMetrics = await loadTextMetrics({fonts}); });
const codes = r => [...new Set([...r.findings.map(f => f.code), ...r.unknowns.map(u => u.code), ...r.states.flatMap(s => s.report.diagnostics.map(d => d.code))])];

test('lines: 2 where every string fits two lines is verified, and the box keeps the height min-height reserves', () => {
  const r = title(300);
  assert.equal(r.status, 'verified', codes(r).join());
  const row = r.states[0].report.sizes.find(s => s.box.startsWith('.t'));
  assert.equal(row.rect.blockSize.constant, '48');
});

test('where some string of the domain takes three lines it is an error, with the string', () => {
  const r = title(200);
  assert.equal(r.status, 'violated');
  const f = r.findings.find(f => f.code === 'E_LAYOUT_TEXT_LINES');
  assert.ok(f && /takes 3 lines/.test(f.message), JSON.stringify(r.findings.map(f => f.message)));
});

test('between the error and the proof it is Unknown', () => {
  const r = title(270);
  assert.equal(r.status, 'unknown');
  assert.ok(codes(r).includes('U_LAYOUT_TEXT_LINES'), codes(r).join());
});

test('without a min-height holding two lines the height is not decided: Unknown, not a pass', () => {
  for (const css of ['', 'min-height:30px']) {
    const r = title(300, {css});
    assert.equal(r.status, 'unknown', css);
    assert.ok(codes(r).includes('U_LAYOUT_TEXT_LINES'), `${css}: ${codes(r)}`);
  }
  // A fixed height that holds two lines is decided too; one that does not is Unknown (the text may take one line).
  assert.equal(title(300, {css: 'height:48px'}).status, 'verified');
  assert.equal(title(300, {css: 'height:30px'}).status, 'unknown');
});

test('lines: N is modeled only for greedy wrapping anywhere', () => {
  for (const [opts, why] of [[{wrap: 'normal'}, 'overflow-wrap: normal'], [{wrap: 'break-word'}, 'break-word'], [{css: 'min-height:48px;text-wrap:balance'}, 'balance'], [{css: 'min-height:48px;hyphens:auto'}, 'hyphens']]) {
    const r = title(300, opts);
    assert.equal(r.status, 'unknown', why);
    assert.ok(codes(r).includes('U_LAYOUT_TEXT_LINES'), `${why}: ${codes(r)}`);
  }
});

// Under the Firefox ua the proof is made again with Firefox's width bounds (textMetrics.engines.firefox): every string
// of the c characters it needs fits from there. Firefox's line breaks of the witness strings are not modeled, so the
// errors are Unknown there (measured: a witness at the edge of Chromium's error widths takes N lines in Firefox).
test('under the Firefox ua, lines: N is proven from Firefox\'s bounds and the errors are Unknown', () => {
  const firefox = (width, opts) => analyzeStates({
    states: [{html: `<div class="c"><span class="t" data-veriss="max-length: 20; lines: 2">Hello …</span><p class="after"></p></div>`, choices: {}}],
    css: `.c{display:grid;grid-template-columns:${width}px}.t{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#000;overflow-wrap:anywhere;min-height:48px}.after{height:10px}`,
  }, {pageCSS, viewport, assumeText: true, textMetrics, fonts, ua: 'firefox', ...opts});
  const wide = firefox(300);
  assert.equal(wide.status, 'verified', codes(wide).join());
  const narrow = firefox(200);
  assert.equal(narrow.status, 'unknown', codes(narrow).join());
  assert.ok(!codes(narrow).includes('E_LAYOUT_TEXT_LINES'), codes(narrow).join());
});

test('lines: N with no min-height is Unknown for its height, and the analysis goes on past it (no internal error)', () => {
  // In a flex item (the row measures it first) and in a grid column.
  for (const wrap of ['.c{display:flex}.t{flex:1 1 0;min-width:0}', '']) {
    const r = analyzeStates({
      states: [{html: '<div class="c"><span class="t" data-veriss="max-length: 20; lines: 2">Hello …</span></div>', choices: {}}],
      css: `.c{display:grid;grid-template-columns:300px}.t{font-family:Roboto;font-size:16px;line-height:24px;font-weight:400;color:#000;overflow-wrap:anywhere}${wrap}`,
    }, {pageCSS, viewport, assumeText: true, textMetrics, fonts});
    const messages = [...r.unknowns, ...r.states.flatMap(s => s.report.diagnostics)].map(d => d.message);
    assert.ok(codes(r).includes('U_LAYOUT_TEXT_LINES'), wrap + codes(r).join());
    assert.ok(!messages.some(m => /Cannot read properties/.test(m)), wrap + messages.join(' | '));
  }
});
