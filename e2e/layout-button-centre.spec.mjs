// A button (or input type=button/submit/reset) that is not a flex or grid container centres its content vertically in
// its content box when the content is shorter than the box (a declared height, min-height, a grid area or flex line
// that stretches it), and leaves it at the top when it overflows; its own align-content does nothing. A flex or grid
// button lays its children out as a div. Each case is analysed with the profile of the browser it runs in (chromium,
// firefox, webkit-<platform>), and every decided rectangle is compared with the browser's at several widths.
// WebKit on macOS draws a button that keeps its native look (no author background or border) at least 15px tall: the
// WebKit profiles leave it Unknown.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {uaProfiles} from '../packages/veriss/src/layout/ua-profile.mjs';
import {loadTextMetrics} from '../packages/veriss/src/text-node.mjs';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const platform = {darwin: 'macos', linux: 'linux'}[process.platform];
const uaOf = engine => uaProfiles[`${engine}-${platform}`] ? `${engine}-${platform}` : engine;
const widths = [300, 450, 600];
const reset = '*{margin:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font:16px/24px sans-serif}'
  + '.b{appearance:none;padding:0;border:0;font:inherit;background:#ccc;display:block}.c{display:block;height:20px}'
  + '.w{display:flex;flex-wrap:wrap;column-gap:5px}.w i{display:block;width:60px;height:4px}';
const one = '<button class="b"><span class="c"></span></button>';
const wrap = '<button class="b"><div class="w"><i></i><i></i><i></i></div></button>';
const cases = [
  ['declared height', '.b{height:40px}', one],
  ['min-height', '.b{min-height:40px}', one],
  ['two children', '.b{height:60px}', '<button class="b"><span class="c"></span><span class="c"></span></button>'],
  ['padding and border', '.b{height:40px;padding:4px 0 10px;border-top:3px solid}', one],
  ['nested block', '.b{height:40px}.d{display:block}', '<button class="b"><span class="d"><span class="c"></span></span></button>'],
  ['align-content end does nothing', '.b{height:40px;align-content:end}', one],
  ['inline-block in a grid area', '.b{display:inline-block}.s{display:grid;grid-template-columns:50px 1fr}.a{height:40px}', `<div class="s"><div class="a"></div>${one}</div>`],
  ['stretched by a grid area', '.s{display:grid;grid-template-columns:50px 1fr}.a{height:40px}', `<div class="s"><div class="a"></div>${one}</div>`],
  ['stretched by a flex line', '.s{display:flex}.a{height:40px;width:50px}.b{flex:1}', `<div class="s"><div class="a"></div>${one}</div>`],
  ['wrapping content, overflowing at narrow widths', '.b{height:10px}.s{display:grid;grid-template-columns:minmax(0,1fr) 200px}', `<div class="s">${wrap}<div></div></div>`, {'.b': {overflowBlock: 'visible'}}],
  ['grid button', '.b{height:40px;display:grid}', one],
  ['flex button', '.b{height:40px;display:flex}', one],
  ['grid button align-content end', '.b{height:40px;display:grid;align-content:end}', one],
  // A shrink-to-fit button in block flow (40px wide here): its auto margins take the room its width leaves.
  ['auto width, margin: 0 auto', '.b{margin:0 auto}.c{width:40px}', `<form>${one}</form>`],
  ['auto width, margin-left: auto', '.b{margin-left:auto}.c{width:40px}', `<form>${one}</form>`],
  ['auto width, margin: 0 auto, min-width', '.b{margin:0 auto;min-width:60px}.c{width:40px}', `<form>${one}</form>`, undefined, {unknownOk: true}],
  ['auto width, margin: 0 auto, rtl', '.b{margin:0 auto}.c{width:40px}.r{direction:rtl}', `<form class="r">${one}</form>`, undefined, {unknownOk: true}],
  // The button lays its content out in a formatting context of its own: a child's margin stays inside it.
  ['child margin stays inside', '.c{width:30px;margin-top:10px}', `<form>${one}<div style="height:7px"></div></form>`],
  ['child margin stays inside, height 60px', '.b{height:60px}.c{width:30px;margin-top:10px}', `<form>${one}<div style="height:7px"></div></form>`],
  ['auto width, margin-right: auto, rtl', '.b{margin-right:auto}.c{width:40px}.r{direction:rtl}', `<form class="r">${one}</form>`, undefined, {unknownOk: true}],
];
const num = t => { const [n, d = '1'] = String(t ?? '0').split('/'); return Number(n) / Number(d); };
const holds = (r, w) => (r.minInclusive === false ? w > r.min : w >= r.min) && (r.maxInclusive === false ? w < r.max : w <= r.max);

for (const [name, css, html, boxes, {unknownOk = false} = {}] of cases) {
  test(`button content: ${name}`, async ({page}, testInfo) => {
    const ua = uaOf(testInfo.project.name), sheet = reset + css;
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: sheet, viewport: {min: widths[0], max: widths.at(-1), height: {min: 600, max: 600}}, ua, ...(boxes ? {boxes} : {})});
    // (Unknown is allowed where it is not modeled; whatever is decided must match.)
    if (unknownOk && report.status === 'unknown') return;
    expect(report.status, `${ua}: ${JSON.stringify(report.diagnostics.filter(d => d.severity !== 'warning').map(d => d.message))}`).not.toBe('unknown');
    let compared = 0;
    for (const width of widths) {
      await page.setViewportSize({width, height: 600});
      await page.setContent(`<!doctype html><html lang="en"><head><style>${sheet}</style></head><body>${html}</body></html>`);
      for (const row of report.sizes.filter(s => s.rect && holds(s.range, width) && s.path.split('/').slice(2).every(seg => /^\d+$/.test(seg)) && s.path.split('/').length > 2)) {
        const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, row.path.split('/').slice(2).map(Number));
        const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
        model.forEach((v, i) => expect(Math.abs(v - browser[i]), `${ua} @${width} ${row.box} [x, y, w, h][${i}]: model ${v}, browser ${browser[i]}`).toBeLessThanOrEqual(1 / 64 + 1e-6));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(widths.length);
  });
}

test('a button with its native look: WebKit draws it at least 15px tall (macOS), and the WebKit profiles are Unknown', async ({page}, testInfo) => {
  const engine = testInfo.project.name;
  const sheet = '*{margin:0;padding:0;box-sizing:border-box}body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.s{display:grid;grid-template-columns:100px 1fr;align-items:start}.w{display:block;height:4px}';
  const html = (style, display) => `<div class="s"><div></div><button class="x" style="display:${display};${style}"><span class="w"></span></button></div>`;
  // (border-spacing, border-collapse and background-repeat keep the native look; border-radius drops it, measured.)
  for (const display of ['block', 'flex', 'grid']) for (const [style, native] of [['', true], ['height:10px', true], ['background:#fff', false], ['border-color:#000', false], ['appearance:none', false],
    ['height:10px;border-spacing:2px', true], ['height:10px;border-collapse:collapse', true], ['height:10px;background-repeat:no-repeat', true], ['height:10px;border-radius:4px', false]]) {
    await page.setContent(`<!doctype html><html lang="en"><head><style>${sheet}</style></head><body>${html(style, display)}</body></html>`);
    const height = await page.evaluate(() => document.querySelector('.x').getBoundingClientRect().height);
    const expected = style.startsWith('height:10px') ? 10 : 8;
    if (engine === 'webkit' && platform === 'macos' && native) expect(height, `${display} ${style}`).toBe(15);
    else if (engine !== 'webkit') expect(height, `${display} ${style}`).toBe(expected);
    else if (!native) expect(height, `${display} ${style}`).toBe(expected);
    if (engine === 'webkit' && native) for (const ua of ['webkit', 'webkit-macos', 'webkit-linux']) {
      const report = analyzeHTML(`<html lang="en"><body>${html(style, display)}</body></html>`, {name: 'P', css: sheet, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, ua});
      expect(report.status, `${ua} ${display} ${style}`).toBe('unknown');
    }
  }
});

// Buttons with text, in a font the model measures (NotoJP, embedded): the text's height places the centred line (and an
// inline element in it, and an inline-block button's baseline); an auto width in block flow is shrink-to-fit.
const fontFile = fileURLToPath(new URL('../packages/veriss/text-metrics/fixtures/japanese-variable.ttf', import.meta.url));
const face = `@font-face{font-family:"NotoJP";src:url(data:font/ttf;base64,${readFileSync(fontFile).toString('base64')});font-display:block}`;
const textReset = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}body{font:16px/24px NotoJP}.b{appearance:none;border:0;font:inherit;background:#ccc;display:block}';
const label = (content, lineHeight = 24, extra = {}) => ({text: {font: {family: 'NotoJP', size: 16, lineHeight, weight: 400}, content, ...extra}, wrap: 'one-line'});
const textCases = [
  ['text raised by min-height in block flow, with an inline element', '.b{min-height:80px;width:200px}', '<form><button class="b">Hi <span class="s">there</span> friend</button></form>', {'.b': label('Hi there friend', 24, {inline: {'.s': 'there'}})}],
  ['inline-block buttons of two heights on a line', '.d{font:16px/20px NotoJP}.b{display:inline-block;font:inherit}.x{height:40px}.y{height:60px}', '<div class="d"><button class="b x">Save</button><button class="b y">Cancel</button></div>', {'.x': label('Save', 20), '.y': label('Cancel', 20)}],
  ['auto width in block flow', '.b{padding:8px 16px}', '<form><button class="b">Send</button></form>', {'.b': label('Send')}],
  ['auto width in block flow, height 40px', '.b{padding:8px 16px;height:40px}', '<form><button class="b">Send</button></form>', {'.b': label('Send')}],
  ['auto width in block flow, min-width', '.b{padding:8px 16px;min-width:120px}', '<form><button class="b">Send</button></form>', {'.b': label('Send')}],
  ['auto width as a grid item (stretched)', '.b{padding:8px 16px}', '<button class="b">Send</button>', {'.b': label('Send')}],
  // The UA text-align: center of a button centres its line of inline-blocks.
  ['inline-blocks centred in a 200px button', '.b{width:200px}.s{display:inline-block;font:14px/20px NotoJP;padding:6px 12px;border:1px solid #000}', '<div><button class="b"><span class="s a">Save</span><span class="s z">Cancel</span></button></div>', {'.s.a': {text: {font: {family: 'NotoJP', size: 14, lineHeight: 20, weight: 400}, content: 'Save'}, wrap: 'one-line'}, '.s.z': {text: {font: {family: 'NotoJP', size: 14, lineHeight: 20, weight: 400}, content: 'Cancel'}, wrap: 'one-line'}}],
  ['auto width in block flow, margin: 0 auto', '.b{padding:8px 16px;margin:0 auto}', '<form><button class="b">Send</button></form>', {'.b': label('Send')}],
  ['auto width in block flow, margin-left: auto', '.b{padding:8px 16px;margin-left:auto}', '<form><button class="b">Send</button></form>', {'.b': label('Send')}],
];
let metrics;
for (const [name, css, html, boxes] of textCases) {
  test(`button text: ${name}`, async ({page}, testInfo) => {
    metrics ??= await loadTextMetrics({fonts: {NotoJP: {file: fontFile}}});
    const ua = uaOf(testInfo.project.name), sheet = textReset + css;
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css: sheet, viewport: {min: widths[0], max: widths.at(-1), height: {min: 600, max: 600}}, ua, boxes}));
    // (Inline bounds are measured in Chromium: the other profiles leave them Unknown.)
    if (testInfo.project.name !== 'chromium' && Object.values(boxes).some(b => b.text?.inline)) { expect(report.diagnostics.some(d => /inline bounds are measured in Chromium/.test(d.message))).toBe(true); return; }
    expect(report.status, `${ua}: ${JSON.stringify(report.diagnostics.filter(d => d.severity !== 'warning').map(d => d.message))}`).not.toBe('unknown');
    let compared = 0;
    for (const width of widths) {
      await page.setViewportSize({width, height: 600});
      await page.setContent(`<!doctype html><html lang="en"><head><style>${face}${sheet}</style></head><body>${html}</body></html>`);
      await page.evaluate(() => Promise.all([...document.fonts].map(f => f.load())));
      for (const row of report.sizes.filter(s => s.rect && holds(s.range, width) && s.path.split('/').slice(2).every(seg => /^\d+$/.test(seg)) && s.path.split('/').length > 2)) {
        const browser = await page.evaluate(indices => { let node = document.body; for (const i of indices) node = node.children[i]; const r = node.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, row.path.split('/').slice(2).map(Number));
        const model = ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => num(row.rect[k].constant) + width * num(row.rect[k].coefficient));
        // (A width from text differs from the engines' by a few hundredths of a pixel (their 1/64px rounding of the
        // shaped advance): 0.05px there. Positions and heights, and widths not from text, to 1/64px.)
        const textWidth = row.box in boxes;
        model.forEach((v, i) => expect(Math.abs(v - browser[i]), `${ua} @${width} ${row.box} [x, y, w, h][${i}]: model ${v}, browser ${browser[i]}`).toBeLessThanOrEqual(i === 2 && textWidth ? 0.05 : 1 / 64 + 1e-6));
        compared++;
      }
      // An inline element's bounds hold the browser's box.
      for (const b of (report.inlineBounds ?? []).filter(b => holds(b.range ?? {min: 0, max: Infinity}, width))) {
        const r = await page.evaluate(sel => { const x = document.querySelector(sel).getBoundingClientRect(); return [x.top, x.bottom]; }, b.box);
        const top = num(b.outer.blockStart.constant), bottom = top + num(b.outer.blockSize.constant);
        expect(top, `${ua} @${width} ${b.box} top`).toBeLessThanOrEqual(r[0] + 1e-6);
        expect(bottom, `${ua} @${width} ${b.box} bottom`).toBeGreaterThanOrEqual(r[1] - 1e-6);
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(widths.length);
  });
}

test('a button centres its text: a cover at its content box\'s start does not hide the start of its text', async ({page}, testInfo) => {
  const ua = uaOf(testInfo.project.name);
  const html = '<main class="m"><div class="w"><button class="t" type="button">Save</button><div class="cv"></div></div></main>';
  const css = '*{margin:0;box-sizing:border-box}html,body,.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.w{position:relative;display:grid;grid-template-columns:minmax(0,1fr)}.t{appearance:none;padding:0;border:0;display:block;font-size:16px;line-height:20px;height:60px;background:#fff;color:#000}.cv{position:absolute;left:0;top:29px;width:10px;height:2px;background:#000}';
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, accessibility: true, ua, boxes: {'.t': {minInlineSize: 0, intrinsicBlockSize: 20}}});
  expect(report.diagnostics.filter(d => d.code === 'E_A11Y_TEXT_START_OBSCURED')).toEqual([]);
  await page.setViewportSize({width: 400, height: 600});
  await page.setContent(`<!doctype html><html lang="en"><head><style>${css}</style></head><body>${html}</body></html>`);
  const start = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.t')); return r.getBoundingClientRect().left; });
  expect(start).toBeGreaterThan(10);
});

test('a WebKit native-look button below 15px: nothing that depends on its height is reported', async ({page}, testInfo) => {
  const ua = uaOf(testInfo.project.name);
  const css = '*{margin:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}.n{display:block;height:4px}.n2{height:8px}';
  const html = '<button class="n2"><span class="n"></span></button><div style="height:3px"></div>';
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, ua});
  await page.setViewportSize({width: 400, height: 600});
  await page.setContent(`<!doctype html><html lang="en"><head><style>${css}</style></head><body>${html}</body></html>`);
  const [y, h] = await page.evaluate(() => [document.querySelector('.n').getBoundingClientRect().top, document.querySelector('.n2').getBoundingClientRect().height]);
  if (testInfo.project.name === 'webkit') {
    if (platform === 'macos') expect(h).toBe(15);
    expect(report.status).toBe('unknown');
    expect(report.diagnostics.filter(d => d.severity !== 'unknown').map(d => d.code)).toEqual([]);
    expect(report.sizes.filter(s => ['.n', '.n2'].includes(s.box) && s.rect)).toEqual([]);
  } else for (const row of report.sizes.filter(s => s.box === '.n' && s.rect)) expect(Number(row.rect.blockStart.constant)).toBe(y);
});

// An empty button: Chromium and Firefox keep the margins around it apart; WebKit lets them collapse through it. The
// Chromium and Firefox profiles decide it, the WebKit profiles (and no profile) leave it Unknown.
const emptyCases = [
  ['own margins', '.b{appearance:none;padding:0;border:0;background:#ccc;display:block;margin:10px 0 15px}', '<form><div style="height:5px"></div><button class="b"></button><div class="z" style="height:7px"></div></form>', 30, 20],
  ['own margins, whitespace, height 0', '.b{appearance:none;padding:0;border:0;background:#ccc;display:block;margin:10px 0 15px;height:0}', '<form><div style="height:5px"></div><button class="b"> </button><div class="z" style="height:7px"></div></form>', 30, 20],
  ['siblings\' margins', '.b{appearance:none;padding:0;border:0;background:#ccc;display:block}', '<form><div style="height:5px;margin-bottom:8px"></div><button class="b"></button><div class="z" style="height:5px;margin-top:6px"></div></form>', 19, 13],
];
for (const [name, css, html, apart, collapsed] of emptyCases) {
  test(`empty button: ${name}`, async ({page}, testInfo) => {
    const engine = testInfo.project.name, ua = uaOf(engine);
    const sheet = '*{margin:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr);align-content:start}' + css;
    await page.setViewportSize({width: 400, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${sheet}</style></head><body>${html}</body></html>`);
    const z = await page.evaluate(() => document.querySelector('.z').getBoundingClientRect().top);
    expect(z).toBe(engine === 'webkit' ? collapsed : apart);
    const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: sheet, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, ua});
    if (engine === 'webkit') expect(report.status).toBe('unknown');
    else expect(report.sizes.filter(s => s.box === '.z' && s.rect).map(s => Number(s.rect.blockStart.constant))).toEqual([z]);
    expect(analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: sheet, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}}).status).toBe('unknown');
  });
}

test('centred text wider than its button starts at its content box\'s start', async ({page}, testInfo) => {
  metrics ??= await loadTextMetrics({fonts: {NotoJP: {file: fontFile}}});
  const ua = uaOf(testInfo.project.name);
  const html = '<main class="m"><div class="w"><button class="t" type="button">Send this message</button><div class="cv"></div></div></main>';
  const css = textReset + '.m{display:grid;grid-template-columns:minmax(0,1fr);background:#fff}.w{position:relative;display:grid;grid-template-columns:60px}.t{appearance:none;border:0;font:inherit;display:block;height:60px;background:#fff;color:#000;white-space:nowrap}.cv{position:absolute;left:0;top:29px;width:10px;height:2px;background:#000}';
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, metrics.resolveOptions({name: 'P', css, accessibility: true, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, ua, boxes: {'.t': {...label('Send this message'), wrap: 'nowrap'}}}));
  expect(report.diagnostics.filter(d => d.code === 'E_A11Y_TEXT_START_OBSCURED').map(d => d.box)).toEqual(['.t']);
  await page.setViewportSize({width: 400, height: 600});
  await page.setContent(`<!doctype html><html lang="en"><head><style>${face}${css}</style></head><body>${html}</body></html>`);
  await page.evaluate(() => Promise.all([...document.fonts].map(f => f.load())));
  const start = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('.t')); return r.getBoundingClientRect().left; });
  expect(start).toBeLessThan(1);
});
