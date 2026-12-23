import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {analyzeHTML} from '../src/html.mjs';

// A button (and input type=button/submit/reset) that is not a flex or grid container centres its content vertically
// in its content box when the content is shorter than the box, and puts it at the top when the content overflows
// (HTML rendering, "button layout"; measured in Chromium, Firefox and WebKit, e2e/layout-button-centre.spec.mjs). Its
// own align-content does nothing. A flex or grid button lays its children out as a div with the same CSS.
const reset = '.b{appearance:none;padding:0;border:0;font:inherit;display:block}.c{display:block;height:20px}';
const run = (css, html, extra = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: `*{box-sizing:border-box;margin:0}body{display:grid;grid-template-columns:minmax(0,1fr)}${reset}${css}`, viewport: {min: 300, max: 600, height: {min: 600, max: 900}}, ...extra});
const tops = (r, label) => r.sizes.filter(s => s.box === label && s.rect).map(s => s.rect.blockStart.constant + (s.rect.blockStart.coefficient === '0' ? '' : `+${s.rect.blockStart.coefficient}w`));
const one = '<button class="b"><span class="c"></span></button>';

test('a block button taller than its content centres it (height, min-height)', () => {
  for (const css of ['.b{height:40px}', '.b{min-height:40px}']) {
    const r = run(css, one);
    assert.equal(r.status, 'verified', css + JSON.stringify(r.diagnostics.filter(d => d.severity === 'unknown')));
    assert.deepEqual([...new Set(tops(r, '.c'))], ['10'], css);
  }
});

test('two children move together; the centring is within the content box (padding, border)', () => {
  const r = run('.b{height:60px}', '<button class="b"><span class="c"></span><span class="c"></span></button>');
  assert.deepEqual([...new Set(tops(r, '.c'))].sort(), ['10', '30']);
  // 40px border box − 4px − 10px padding − 3px border = 23px content box: (23 − 20) / 2 below its top (7px).
  const p = run('.b{height:40px;padding:4px 0 10px;border-top:3px solid}', one);
  assert.deepEqual([...new Set(tops(p, '.c'))], ['17/2']);
});

test('a stretched button centres its content (grid area, flex line)', () => {
  const g = run('.s{display:grid;grid-template-columns:50px 1fr}.a{height:40px}', `<div class="s"><div class="a"></div>${one}</div>`);
  assert.equal(g.status, 'verified', JSON.stringify(g.diagnostics.filter(d => d.severity === 'unknown')));
  assert.deepEqual([...new Set(tops(g, '.c'))], ['10']);
  const f = run('.s{display:flex}.a{height:40px;width:50px}.b{flex:1}', `<div class="s"><div class="a"></div>${one}</div>`);
  if (f.status === 'verified') assert.deepEqual([...new Set(tops(f, '.c'))], ['10']);
});

test('the button ignores its align-content', () => {
  for (const v of ['start', 'end', 'center', 'unsafe center', 'space-between']) assert.deepEqual([...new Set(tops(run(`.b{height:40px;align-content:${v}}`, one), '.c'))], ['10'], v);
});

test('content taller than the button stays at its top', () => {
  const r = run('.b{height:10px}', one, {boxes: {'.b': {overflowBlock: 'visible'}}});
  assert.deepEqual([...new Set(tops(r, '.c'))], ['0']);
});

test('content whose height changes with the width: centred where it fits, at the top where it overflows', () => {
  // Three 60px boxes (gap 5px) of 4px wrap onto 1, 2 or 3 lines; the button is 10px tall.
  const r = run('.b{height:10px}.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}.s{display:grid;grid-template-columns:minmax(0,1fr) 200px}',
    '<div class="s"><button class="b"><div class="w"><i></i><i></i><i></i></div></button><div></div></div>', {viewport: {min: 250, max: 600, height: {min: 600, max: 900}}, boxes: {'.b': {overflowBlock: 'visible'}}});
  // Content box 50–130px: 3 lines (12px, overflowing): 0. 130–195: 2 lines (8px): 1. From 195: 1 line (4px): 3.
  const rows = r.sizes.filter(s => s.box === '.w' && s.rect).map(s => [s.range.min, s.rect.blockStart.constant]).sort((a, b) => a[0] - b[0]);
  assert.deepEqual(rows.map(([, y]) => y).filter((y, i, a) => y !== a[i - 1]), ['0', '1', '3'], JSON.stringify(rows));
});

test('a flex or grid button lays its children out from the top, as a div', () => {
  assert.deepEqual([...new Set(tops(run('.b{height:40px;display:grid}', one), '.c'))], ['0']);
  assert.deepEqual([...new Set(tops(run('.b{height:40px;display:flex}', one), '.c'))], ['0']);
  assert.deepEqual([...new Set(tops(run('.b{height:40px;display:grid;align-content:end}', one), '.c'))], ['20']);
});

test('the same in each browser profile', () => {
  for (const ua of ['chromium', 'firefox', 'webkit-linux']) assert.deepEqual([...new Set(tops(run('.b{height:40px}', one, {ua}), '.c'))], ['10'], ua);
});

test('a nested block descendant moves with the centred content', () => {
  const r = run('.b{height:40px}.d{display:block}', '<button class="b"><span class="d"><span class="c"></span></span></button>');
  assert.deepEqual([...new Set(tops(r, '.c'))], ['10']);
  assert.deepEqual([...new Set(tops(r, '.d'))], ['10']);
});

test('a button whose content is a line of inline-blocks: modeled at its content height in block flow, Unknown where it may be taller', async () => {
  const {fileURLToPath} = await import('node:url');
  const {loadTextMetrics} = await import('../src/text-node.mjs');
  const metrics = await loadTextMetrics({fonts: {Roboto: {file: fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}}});
  const label = content => ({text: {font: {family: 'Roboto', size: 14, lineHeight: 20, weight: 400}, content}, wrap: 'one-line'});
  const css = '*{box-sizing:border-box;margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font-family:Roboto;font-weight:400}'
    + '.p{appearance:none;padding:0;border:0;display:block;width:200px;font:16px/24px Roboto}.c{display:inline-block;font-size:14px;line-height:20px;padding:6px 12px;border:1px solid #000}';
  const go = (extra, wrap = x => `<div>${x}</div>`) => analyzeHTML(`<html lang="en"><body>${wrap('<button class="p"><span class="c a">Save</span><span class="c b">Cancel</span></button>')}</body></html>`, metrics.resolveOptions({name: 'P', css: css + extra, viewport: {min: 320, max: 800, height: {min: 600, max: 900}}, boxes: {'.a': label('Save'), '.b': label('Cancel')}}));
  const auto = go('');
  assert.equal(auto.status, 'verified', JSON.stringify(auto.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));
  assert.deepEqual([...new Set(tops(auto, '.c.a'))], ['0']);
  // A declared height, and a grid area whose row another item may make taller (stretched).
  for (const tall of [go('.p{height:60px}'), go('', x => x)]) {
    assert.equal(tall.status, 'unknown');
    assert.ok(tall.diagnostics.some(d => d.severity === 'unknown' && /centred vertically/.test(d.message)), JSON.stringify(tall.diagnostics.map(d => d.message)));
  }
});

test('a button\'s text starts on its centred line: the text checks look there', () => {
  // A 60px button with one 20px line: the line is at 20–40px, its start point at y = 30px.
  const html = '<html lang="en"><body><main class="m"><div class="w"><button class="t" type="button">Save</button><div class="cv"></div></div></main></body></html>';
  const css = top => `*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.w{position:relative;display:grid;grid-template-columns:minmax(0,1fr)}.t{appearance:none;padding:0;border:0;display:block;font-size:16px;line-height:20px;height:60px;background:#fff;color:#000;text-align:left}.cv{position:absolute;left:0;top:${top}px;width:10px;height:4px;background:#000}`;
  const start = top => analyzeHTML(html, {name: 'P', css: css(top), viewport: {min: 320, max: 800, height: {min: 480, max: 900}}, accessibility: true, boxes: {'.t': {minInlineSize: 0, intrinsicBlockSize: 20}}})
    .diagnostics.filter(d => d.code === 'E_A11Y_TEXT_START_OBSCURED').map(d => d.box);
  assert.deepEqual(start(28), ['.t']);
  assert.deepEqual(start(8), []);
});

// WebKit (macOS) draws a button that keeps its native look (appearance auto, with no author background or border) as
// an aqua push button at least 15px tall, whatever its height, display or font (measured: 15px for a 4px content, for
// height: 10px, for flex and grid buttons; an author background, border or border-radius, or appearance: none, drops
// it). Linux WebKit is not measured (the macOS floor is assumed). A WebKit profile leaves such a button Unknown where
// its height may be below 15px (a border-radius alone, which drops the native look too, is not read: still Unknown);
// Chromium and Firefox have no floor.
test('a WebKit button with its native look is Unknown (its native minimum height); styled, it is modeled', () => {
  const wk = '*{padding:0}.s{display:grid;grid-template-columns:100px 1fr}.w{display:block;height:4px}';
  const html = '<div class="s"><div></div><button class="x"><span class="w"></span></button></div>';
  const go = (css, ua) => run(`${wk}.x{appearance:auto;display:flex}${css}`, html, {ua});
  for (const ua of ['webkit', 'webkit-macos', 'webkit-linux']) {
    const r = go('', ua);
    assert.equal(r.status, 'unknown', ua);
    assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_BROWSER' && /native/.test(d.message)), ua + JSON.stringify(r.diagnostics.map(d => d.message)));
    for (const styled of ['.x{background:#fff}', '.x{background:none}', '.x{border:2px solid}', '.x{border-color:red}', '.x{appearance:none}']) assert.ok(!go(styled, ua).diagnostics.some(d => /native/.test(d.message)), ua + styled);
  }
  for (const ua of [undefined, 'chromium', 'firefox']) assert.equal(go('', ua).status, 'verified', String(ua));
  // At least 15px tall: the floor does not bind, and it is modeled.
  for (const ua of ['webkit-macos', 'webkit-linux']) assert.equal(go('.x{height:15px}', ua).status, 'verified', ua);
  assert.equal(go('.x{height:14px}', 'webkit-macos').status, 'unknown');
});

// Measured text in NotoJP (16px/24px): what the button's line places.
const noto = async () => {
  const {fileURLToPath} = await import('node:url');
  const {loadTextMetrics} = await import('../src/text-node.mjs');
  return loadTextMetrics({fonts: {NotoJP: {file: fileURLToPath(new URL('../text-metrics/fixtures/japanese-variable.ttf', import.meta.url))}}});
};
const notoText = (content, extra = {}) => ({text: {font: {family: 'NotoJP', size: 16, lineHeight: 24, weight: 400}, content, ...extra}, wrap: 'one-line'});
const notoCss = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font:16px/24px NotoJP}.b{appearance:none;border:0;font:inherit;background:#ccc;display:block}';
const notoRun = (metrics, css, html, boxes, extra = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css: notoCss + css, accessibility: true, integrity: true, viewport: {min: 300, max: 600, height: {min: 600, max: 900}}, boxes, ...extra}));

test('a text button in block flow raised by its min-height centres its text (an inline element in it moves down)', async () => {
  const metrics = await noto();
  // An 80px button with one 24px line: the line is at 28–52px (measured in Chromium, Firefox and WebKit).
  const r = notoRun(metrics, '.b{min-height:80px;width:200px}', '<form><button class="b">Hi <span class="s">there</span> friend</button></form>', {'.b': notoText('Hi there friend', {inline: {'.s': 'there'}})});
  const bounds = (r.inlineBounds ?? []).filter(b => b.box === '.s');
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.map(d => d.message)));
  assert.ok(bounds.length);
  const value = text => text.split('/').map(Number).reduce((a, b) => a / b);
  for (const b of bounds) {
    const start = value(b.outer.blockStart.constant), end = start + value(b.outer.blockSize.constant);
    assert.ok(start > 20 && start <= 28 && end >= 52, `${start}..${end}`);
  }
});

test('inline-block buttons of different heights on one line: each centres its text, which sets its baseline', async () => {
  const metrics = await noto();
  // 40px and 60px buttons, one 20px line each: their baselines (10px and 20px below their tops, plus the line's) are
  // aligned, so the 40px one sits 10px lower (measured in Chromium, Firefox and WebKit).
  const r = notoRun(metrics, '.d{font:16px/20px NotoJP}.b{display:inline-block;font:inherit}.x{height:40px}.y{height:60px}', '<div class="d"><button class="b x">Save</button><button class="b y">Cancel</button></div>',
    {'.x': notoText('Save', {font: {family: 'NotoJP', size: 16, lineHeight: 20, weight: 400}}), '.y': notoText('Cancel', {font: {family: 'NotoJP', size: 16, lineHeight: 20, weight: 400}})});
  assert.equal(r.status, 'verified', JSON.stringify(r.diagnostics.map(d => d.message)));
  assert.deepEqual([...new Set(tops(r, '.b.x'))], ['10']);
  assert.deepEqual([...new Set(tops(r, '.b.y'))], ['0']);
});

test('a button with an auto width in block flow is shrink-to-fit; stretched as a grid item', async () => {
  const metrics = await noto();
  const width = (r, label) => [...new Set(r.sizes.filter(s => s.box === label && s.rect).map(s => `${s.rect.inlineSize.constant}+${s.rect.inlineSize.coefficient}w`))];
  const flow = notoRun(metrics, '.b{padding:8px 16px}', '<form><button class="b">Send</button></form>', {'.b': notoText('Send')});
  assert.equal(flow.status, 'verified', JSON.stringify(flow.diagnostics.map(d => d.message)));
  // Its text's width and its padding, at every viewport width (not the line's width).
  assert.ok(width(flow, '.b').every(w => w.endsWith('+0w')), JSON.stringify(width(flow, '.b')));
  // min-width and max-width bound it.
  const bounded = notoRun(metrics, '.b{padding:8px 16px;min-width:120px}', '<form><button class="b">Send</button></form>', {'.b': notoText('Send')});
  assert.deepEqual(width(bounded, '.b'), ['120+0w']);
  // A grid item is stretched (justify-self: normal).
  const grid = notoRun(metrics, '.b{padding:8px 16px}', '<button class="b">Send</button>', {'.b': notoText('Send')});
  assert.ok(width(grid, '.b').every(w => w.endsWith('+1w')), JSON.stringify(width(grid, '.b')));
  // Other displays in block flow, and an absolute button between two insets, stay Unknown.
  for (const [css, html] of [['.b{display:flow-root}', '<form><button class="b">Send</button></form>'], ['.b{display:flex}', '<form><button class="b">Send</button></form>'],
    ['form{position:relative;height:40px}.b{position:absolute;top:0;left:0;right:0}', '<form><button class="b">Send</button></form>']]) {
    const r = notoRun(metrics, css, html, {'.b': notoText('Send')});
    assert.equal(r.status, 'unknown', css);
    assert.ok(r.diagnostics.some(d => /shrink-to-fit/.test(d.message)), css + JSON.stringify(r.diagnostics.map(d => d.message)));
  }
});

test('a stretched text button without a text height is modeled; a cover over it is Unknown (where its text starts is not known)', () => {
  const css = '.bar{display:grid;grid-template-columns:200px;grid-template-rows:40px;position:relative}.b{appearance:none;display:block;padding:0;border:0;background:#fff;color:#000;font-size:16px;line-height:20px}';
  const go = extra => analyzeHTML(`<html lang="en"><body><main class="bar"><button class="b" type="button">Save</button>${extra}</main></body></html>`, {name: 'P', css: `*{margin:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}${css}.cv{position:absolute;left:0;top:18px;width:10px;height:4px;background:#000}`, viewport: {min: 320, max: 800, height: {min: 480, max: 900}}, accessibility: true, integrity: true, boxes: {'.b': {minInlineSize: 0, overflowBlock: 'visible'}}});
  const plain = go('');
  assert.equal(plain.status, 'verified', JSON.stringify(plain.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)));
  const covered = go('<div class="cv"></div>');
  assert.ok(covered.diagnostics.some(d => d.code === 'U_A11Y_TEXT_UNPLACED'), JSON.stringify(covered.diagnostics.map(d => d.code)));
  assert.ok(!covered.diagnostics.some(d => d.code === 'E_A11Y_TEXT_START_OBSCURED'));
});

test('WebKit: border-spacing, border-collapse and background-repeat keep the native look; a grid row may stretch it past 15px', () => {
  const wk = '*{padding:0}.s{display:grid;grid-template-columns:100px 1fr}.w{display:block;height:4px}';
  const go = (css, html = '<div class="s"><div></div><button class="x"><span class="w"></span></button></div>') => run(`${wk}.x{appearance:auto;display:flex}${css}`, html, {ua: 'webkit-macos'});
  for (const kept of ['.x{border-spacing:2px}', '.x{border-collapse:collapse}', '.x{background-repeat:no-repeat}']) {
    const r = go(kept);
    assert.ok(r.diagnostics.some(d => d.code === 'U_LAYOUT_BROWSER' && /native/.test(d.message)), kept);
  }
  // A 40px grid row stretches it to 40px: above the floor.
  const tall = go('', '<div class="s"><div style="height:40px"></div><button class="x"><span class="w"></span></button></div>');
  assert.equal(tall.status, 'verified', JSON.stringify(tall.diagnostics.map(d => d.message)));
});

test('a shrink-to-fit button in block flow: its auto margins take the room its width leaves', () => {
  // A 40px child: the button is 40px wide; margin: 0 auto centres it, margin-left: auto puts it at the end (measured in
  // Chromium, Firefox and WebKit: at 80px wide, x = 20 and 40).
  const css = '.c{width:40px}';
  const xs = r => [...new Set(r.sizes.filter(s => s.box === '.b' && s.rect).map(s => `${s.rect.inlineStart.constant}+${s.rect.inlineStart.coefficient}w`))];
  const centred = run(`${css}.b{margin:0 auto}`, `<form>${one}</form>`);
  assert.equal(centred.status, 'verified', JSON.stringify(centred.diagnostics.map(d => d.message)));
  assert.deepEqual(xs(centred), ['-20+1/2w']);
  assert.deepEqual(xs(run(`${css}.b{margin-left:auto}`, `<form>${one}</form>`)), ['-40+1w']);
  // With a min-width, or right to left: where decided, at the browsers' place.
  for (const [extra, html, x] of [['.b{margin:0 auto;min-width:60px}', `<form>${one}</form>`, '-30+1/2w'], ['.b{margin:0 auto}.r{direction:rtl}', `<form class="r">${one}</form>`, '-20+1/2w'], ['.b{margin-right:auto}.r{direction:rtl}', `<form class="r">${one}</form>`, '0+0w'], ['.r{direction:rtl}', `<form class="r">${one}</form>`, '-40+1w']]) {
    const r = run(css + extra, html);
    if (r.status !== 'unknown') assert.deepEqual(xs(r), [x], extra);
  }
});

test('a button keeps its content\'s margins inside it (it lays its content out in a formatting context of its own)', () => {
  // A child's margin-top does not collapse through the button: the button is 30px tall at y = 0, the child at y = 10;
  // in a 60px button the 30px content is centred: the child at 15 + 10 (measured in Chromium, Firefox and WebKit).
  const go = extra => run(`.b{background:#ccc}.c{width:30px;margin-top:10px}${extra}`, '<form><button class="b"><span class="c"></span></button><div class="d" style="height:7px"></div></form>');
  const at = (r, label) => [...new Set(r.sizes.filter(s => s.box === label && s.rect).map(s => `${s.rect.blockStart.constant}/${s.rect.blockSize.constant}`))];
  const auto = go('');
  assert.equal(auto.status, 'verified', JSON.stringify(auto.diagnostics.map(d => d.message)));
  assert.deepEqual([at(auto, '.b'), at(auto, '.c'), at(auto, '.d')], [['0/30'], ['10/20'], ['30/7']]);
  const tall = go('.b{height:60px}');
  assert.deepEqual([at(tall, '.b'), at(tall, '.c'), at(tall, '.d')], [['0/60'], ['25/20'], ['60/7']]);
});

test('a button centres its text (the UA text-align: center): the start of its text is not at its content box\'s start', () => {
  const html = '<html lang="en"><body><main class="m"><div class="w"><button class="t" type="button">Save</button><div class="cv"></div></div></main></body></html>';
  const css = '*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.w{position:relative;display:grid;grid-template-columns:minmax(0,1fr)}.t{appearance:none;padding:0;border:0;display:block;font-size:16px;line-height:20px;height:60px;background:#fff;color:#000}.cv{position:absolute;left:0;top:29px;width:10px;height:2px;background:#000}';
  const r = analyzeHTML(html, {name: 'P', css, viewport: {min: 320, max: 800, height: {min: 480, max: 900}}, accessibility: true, boxes: {'.t': {minInlineSize: 0, intrinsicBlockSize: 20}}});
  assert.ok(!r.diagnostics.some(d => d.code === 'E_A11Y_TEXT_START_OBSCURED'), JSON.stringify(r.diagnostics.map(d => d.code)));
  // With text-align: left it starts there, and the cover hides it.
  const left = analyzeHTML(html, {name: 'P', css: css + '.t{text-align:left}', viewport: {min: 320, max: 800, height: {min: 480, max: 900}}, accessibility: true, boxes: {'.t': {minInlineSize: 0, intrinsicBlockSize: 20}}});
  assert.ok(left.diagnostics.some(d => d.code === 'E_A11Y_TEXT_START_OBSCURED'));
});

test('WebKit: a native-look button below 15px reports nothing that depends on its height (its content, its overflow)', () => {
  const css = '.n{display:block;height:4px}.n2{height:8px}';
  for (const extra of ['', '.n2{background-position:0 0}']) {
    const r = run(css + extra, '<button class="n2"><span class="n"></span></button><div style="height:3px"></div>', {ua: 'webkit-macos'});
    assert.equal(r.status, 'unknown');
    assert.deepEqual(r.diagnostics.filter(d => d.severity !== 'unknown' && /^\.n/.test(String(d.box))).map(d => d.code), [], extra);
    assert.deepEqual(r.sizes.filter(s => ['.n', '.n2'].includes(s.box) && s.rect).map(s => s.box), [], extra);
  }
});

test('an empty button: WebKit lets margins collapse through it (Unknown there and without a profile), Chromium and Firefox do not', () => {
  const at = (r, label) => [...new Set(r.sizes.filter(s => s.box === label && s.rect).map(s => s.rect.blockStart.constant))];
  // Its own margins (10px, 15px) after a 5px box: .z at 30 in Chromium and Firefox, 20 in WebKit (measured); and the
  // siblings' margins (8px, 6px) around it: 19 and 13.
  for (const [css, html, z] of [
    ['.b{background:#ccc;margin:10px 0 15px}', '<form><div style="height:5px"></div><button class="b"></button><div class="z" style="height:7px"></div></form>', '30'],
    ['.b{background:#ccc;margin:10px 0 15px;height:0}', '<form><div style="height:5px"></div><button class="b"> </button><div class="z" style="height:7px"></div></form>', '30'],
    ['', '<form><div style="height:5px;margin-bottom:8px"></div><button class="b"></button><div class="z" style="height:5px;margin-top:6px"></div></form>', '19'],
  ]) {
    for (const ua of [undefined, 'webkit', 'webkit-macos', 'webkit-linux']) {
      const r = run(css, html, {ua});
      assert.equal(r.status, 'unknown', `${ua} ${css} ${html}`);
      assert.ok(r.diagnostics.some(d => d.severity === 'unknown' && /collapse/.test(d.message)), JSON.stringify(r.diagnostics.map(d => d.message)));
    }
    for (const ua of ['chromium', 'firefox']) {
      const r = run(css, html, {ua});
      assert.equal(r.status, 'verified', `${ua} ${html} ${JSON.stringify(r.diagnostics.map(d => d.message))}`);
      assert.deepEqual(at(r, '.z'), [z], `${ua} ${html}`);
    }
  }
  // With content (a child, even an empty block) the margins stay apart everywhere.
  const kept = run('.b{background:#ccc;margin:10px 0 15px}', '<form><div style="height:5px"></div><button class="b"><span style="display:block"></span></button><div class="z" style="height:7px"></div></form>');
  assert.equal(kept.status, 'verified', JSON.stringify(kept.diagnostics.map(d => d.message)));
  assert.deepEqual(at(kept, '.z'), ['30']);
});

test('centred text wider than its button starts at its content box\'s start: a cover there hides it', async () => {
  const metrics = await noto();
  const html = '<main class="m"><div class="w"><button class="t" type="button">Send this message</button><div class="cv"></div></div></main>';
  const css = width => `.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.w{position:relative;display:grid;grid-template-columns:${width}px}.t{appearance:none;border:0;font:inherit;display:block;height:60px;background:#fff;color:#000;white-space:nowrap}.cv{position:absolute;left:0;top:29px;width:10px;height:2px;background:#000}`;
  const go = width => notoRun(metrics, css(width), html, {'.t': {...notoText('Send this message'), wrap: 'nowrap'}}).diagnostics.filter(d => d.code === 'E_A11Y_TEXT_START_OBSCURED').map(d => d.box);
  assert.deepEqual(go(60), ['.t']);
  assert.deepEqual(go(250), []);
});

test('a button\'s centred text of unmeasured width: a cover at its content box\'s start is Unknown (the text may be wider than the button)', () => {
  const html = '<html lang="en"><body><main class="m"><div class="w"><button class="t" type="button">Save</button><div class="cv"></div></div></main></body></html>';
  const css = '*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.w{position:relative;display:grid;grid-template-columns:20px}.t{appearance:none;padding:0;border:0;display:block;font-size:16px;line-height:20px;height:60px;background:#fff;color:#000}.cv{position:absolute;left:0;top:29px;width:10px;height:2px;background:#000;pointer-events:none}';
  const go = contract => analyzeHTML(html, {name: 'P', css, viewport: {min: 320, max: 800, height: {min: 480, max: 900}}, accessibility: true, boxes: {'.t': {intrinsicBlockSize: 20, ...contract}}});
  const r = go({minInlineSize: 0});
  assert.ok(r.diagnostics.some(d => d.code === 'U_A11Y_TEXT_UNPLACED'), JSON.stringify(r.diagnostics.map(d => d.code)));
  assert.notEqual(r.status, 'verified');
  // Its widest line fits with room: centred, not at the start.
  assert.ok(!go({minInlineSize: 0, maxInlineSize: 10}).diagnostics.some(d => /TEXT_UNPLACED|TEXT_START/.test(d.code)));
});
