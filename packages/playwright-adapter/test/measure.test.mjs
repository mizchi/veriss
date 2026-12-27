import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import {analyzeLocator, analyzePage} from '../src/index.mjs';
import {unbrokenWord} from '../src/measure.mjs';

const required = process.env.VERISS_PLAYWRIGHT_ENGINES?.split(',').filter(Boolean);
const engines = [];
for (const name of required ?? ['chromium', 'firefox', 'webkit']) {
  try { engines.push([name, await playwright[name].launch()]); } catch (error) {
    if (required) throw error;
    console.error(`${name} skipped: ${error.message.split('\n')[0]}`);
  }
}
const skip = engines.length ? false : 'no browser is installed (npx playwright install chromium firefox webkit)';
test.after(() => Promise.all(engines.map(([, b]) => b.close())));
let browser;
const test3 = (name, opts, body) => {
  if (!engines.length) return test(name, opts, body);
  for (const [engine, b] of engines) test(`${name} [${engine}]`, opts, () => { browser = b; return body(); });
};
async function withPage(html, run) {
  const page = await browser.newPage();
  try { await page.setContent(`<!doctype html><html lang="en">${html}</html>`); return await run(page); } finally { await page.close(); }
}
const options = {name: 'P', viewport: {min: 375, max: 375}, measure: true};

// #231: a colour row of a side panel, a label and a group of swatches in a flex row. The label's text has no width
// the static analysis knows, so the row is Unknown until the label is measured.
const row = (width, css = '') => `<style>*{box-sizing:border-box}body{margin:0;font:16px/20px Arial}.panel{width:${width}px}.row{display:flex;gap:4px}.label{font-family:Arial;font-size:16px;line-height:20px}.sw{display:flex;gap:4px}.sw button{flex:none;width:40px;padding:0;border:0}${css}</style><body><div class="panel"><div class="row"><span class="label">Stroke</span><div class="sw"><button></button><button></button><button></button><button></button></div></div></div></body>`;
const overflow = page => page.evaluate(() => { const r = document.querySelector('.row'); return r.scrollWidth - r.clientWidth; });

test3('a label measured in the browser lets the row be analysed, and the overflow matches the browser', {skip}, () => withPage(row(194), async page => {
  const report = await analyzePage(page, options);
  const m = report.measurement;
  assert.equal(m.first.status, 'unknown');
  assert.deepEqual(m.first.diagnostics.flatMap(d => d.needs ?? []).map(n => [n.box, n.contract]), [['.label', 'minInlineSize']]);
  assert.deepEqual(m.supplied.map(s => s.box), ['.label']);
  assert.equal(m.supplied[0].source, 'range');
  assert.ok(m.supplied[0].minInlineSize > 0 && m.supplied[0].minInlineSize === m.supplied[0].maxInlineSize, JSON.stringify(m.supplied));
  assert.equal(m.outcome, 'violated', JSON.stringify(report.diagnostics));
  const d = report.diagnostics.find(x => x.code === 'E_LAYOUT_TRACKS');
  assert.ok(d, JSON.stringify(report.diagnostics));
  assert.equal(d.witness.available, 194);
  assert.ok(Math.abs(d.witness.required - d.witness.available - await overflow(page)) < 1, `${d.witness.required} vs ${await overflow(page)}`);
  assert.equal(m.conditions.viewport.width, page.viewportSize().width);
}));

test3('a row that fits once measured passes as observed, not as verified', {skip}, () => withPage(row(300), async page => {
  const report = await analyzePage(page, options);
  assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics));
  assert.equal(report.measurement.outcome, 'observed-pass');
}));

test3('a font that changes with the viewport keeps the measured row Unknown at the other widths', {skip}, () => withPage(row(300, '@media (max-width:600px){.label{font-size:30px}}'), async page => {
  const report = await analyzePage(page, {...options, viewport: {min: 375, max: 1280}});
  assert.equal(report.measurement.outcome, 'unknown', JSON.stringify(report.diagnostics));
  assert.notEqual(report.status, 'verified');
}));

test3('text whose width cannot be measured on its own stays unresolved, with the reason', {skip}, () => withPage(row(194, '.label{letter-spacing:1px}'), async page => {
  const report = await analyzePage(page, options);
  assert.equal(report.measurement.outcome, 'unknown');
  assert.deepEqual(report.measurement.supplied, []);
  assert.match(report.measurement.unresolved[0].reason, /letter-spacing/);
  assert.equal(report.measurement.unresolved[0].box, '.label');
}));

test3('a page that changes while it is measured is not passed', {skip}, () => withPage(row(300), async page => {
  let calls = 0;
  const changing = {evaluate: async (fn, arg) => { if (++calls === 2) await page.evaluate(() => document.body.append(document.createElement('div'))); return page.evaluate(fn, arg); }};
  const report = await analyzePage(changing, options);
  assert.equal(report.measurement.outcome, 'unknown');
  assert.match(report.measurement.unresolved[0].reason, /changed/);
  assert.notEqual(report.status, 'verified');
}));

test3('analyzeLocator measures too', {skip}, () => withPage(`<h1 style="margin:1em 0">T</h1>${row(194)}`, async page => {
  const report = await analyzeLocator(page.locator('.panel'), options);
  assert.equal(report.measurement.outcome, 'violated', JSON.stringify(report.diagnostics));
}));

test3('a selector on the class attribute does not keep a box from being measured: the analysed tree gets no class', {skip}, () => withPage(row(194, '[class$="label"]{color:red}'), async page => {
  const report = await analyzePage(page, options);
  assert.equal(report.measurement.outcome, 'violated', JSON.stringify(report.measurement.unresolved));
}));

// #257, #258: the page is live at 1280px; the options below analyse that width, or a range with other widths in it.
const wide = {...options, viewport: {min: 1280, max: 1280}}, ranged = {...options, viewport: {min: 375, max: 1280}};
const label = text => `<span class="label">${text}</span>`, holding = (width, css, html) => row(width, css).replace(label('Stroke'), html);
const outcome = async (page, opts) => (await analyzePage(page, opts)).measurement;
const live = (html, run) => withPage(html, async page => { await page.setViewportSize({width: 1280, height: 720}); return run(page); });
const over = async (page, width) => { await page.setViewportSize({width, height: 720}); return page.evaluate(() => { const r = document.querySelector('.row'); return r.scrollWidth - r.clientWidth; }); };

for (const [name, html, opts, width] of [
  ['text-indent', row(240, '.label{text-indent:80px}'), wide, 1280],
  ['text-indent at another width', row(240, '@media(max-width:600px){.label{text-indent:80px}}'), ranged, 375],
  ['another fallback font at another width', row(224, '.label{font-family:NoSuchFont,Arial}@media(max-width:600px){.label{font-family:NoSuchFont,"Courier New",monospace}}'), ranged, 375],
  ['white-space: nowrap at another width', holding(290, '.sw{flex:none}@media(max-width:600px){.panel{width:240px}.label{white-space:nowrap}}', label('Stroke color')), ranged, 375],
  ['a transform on the label at the live width only', row(194, '@media(min-width:1000px){.label{transform:scale(.5)}}'), {...options, viewport: {min: 375, max: 375}}, 375],
  ['a transform on an ancestor at the live width only', row(194, '@media(min-width:1000px){.panel{scale:.5}}'), {...options, viewport: {min: 375, max: 375}}, 375],
  ['zoom on an ancestor at the live width only', row(194, '@media(min-width:1000px){.panel{zoom:.5}}'), {...options, viewport: {min: 375, max: 375}}, 375],
  ['another first letter at the live width only', row(194, '@media(min-width:1000px){.label::first-letter{font-size:1px}}'), {...options, viewport: {min: 375, max: 375}}, 375],
]) test3(`a row that overflows does not pass on a measured width: ${name}`, {skip}, () => live(html, async page => {
  const m = await outcome(page, opts);
  assert.ok(await over(page, width) > 0, 'the row overflows in the browser');
  assert.ok(m.outcome === 'violated' || m.outcome === 'unknown', m.outcome);
}));

test3('a transform the page is measured under is refused; a translation is not', {skip}, async () => {
  await live(row(194, '@media(min-width:1000px){.panel{transform:rotate(30deg)}}'), async page => {
    const m = await outcome(page, options);
    assert.match(m.unresolved[0].reason, /transform/);
    assert.deepEqual(m.supplied, []);
  });
  await live(row(300, '@media(min-width:1000px){.panel{transform:translate(10px,4px)}}'), async page => assert.equal((await outcome(page, options)).outcome, 'observed-pass'));
});

test3('text that wraps elsewhere than at spaces is not measured, so a row that fits is no violation', {skip}, () => live(holding(290, '@media(max-width:600px){.panel{width:200px}}', label('(a)(b)(c)(d)')), async page => {
  const m = await outcome(page, ranged);
  assert.equal(await over(page, 375), 0);
  assert.equal(m.outcome, 'unknown');
  assert.match(m.unresolved[0].reason, /space/);
}));

test3('overflow-wrap: anywhere at another width does not make a violation of the measured words', {skip}, () => live(row(300, '@media(max-width:600px){.panel{width:194px}.label{overflow-wrap:anywhere}}'), async page => {
  const m = await outcome(page, ranged);
  assert.equal(await over(page, 375), 0);
  assert.equal(m.outcome, 'unknown');
}));

// The min-content width measured is the one the browser lays out, for each form of word that is accepted.
test3('the words accepted have no break inside, whatever the punctuation', {skip}, () => live('<body style="font:16px/20px Arial;width:0"></body>', async page => {
  const tokens = [...'a1.,:;!\'"()&'], words = [];
  (function add(word, left) { if (word) words.push(word); if (left) for (const t of tokens) add(word + t, left - 1); })('', 4);
  const texts = words.flatMap(w => [w, `xy${w}zz`]).filter(t => unbrokenWord.test(t));
  assert.ok(texts.length > 5000 && ['(see', 'below).', '"Yes!"', 'e.g.,', '3.5', "don't", 'R&D', '("a")'].every(w => unbrokenWord.test(w)));
  const broken = await page.evaluate(list => {
    const boxes = list.map(t => { const d = document.createElement('div'); d.textContent = t; return d; });
    document.body.append(...boxes);
    return list.filter((t, i) => boxes[i].getBoundingClientRect().height > 21);
  }, texts);
  assert.deepEqual(broken, []);
}));

test3('a box named by two Unknowns is measured once, and its measurement is used', {skip}, () => live(row(300, '.panel{max-width:100%}'), async page => {
  const report = await analyzePage(page, {...options, viewport: {min: 240, max: 1280}});
  const needs = report.measurement.first.diagnostics.flatMap(d => d.needs ?? []);
  assert.ok(needs.length > new Set(needs.map(n => n.path)).size, 'the first analysis names it twice');
  assert.equal(report.measurement.outcome, 'observed-pass', JSON.stringify(report.measurement.unresolved));
  assert.equal(report.measurement.supplied.length, 1);
}));

test3('an unresolved need keeps the contract it asked for', {skip}, () => live(row(300, '.label{letter-spacing:1px}'), async page => {
  const m = await outcome(page, wide), key = n => `${n.path} ${n.contract}`;
  assert.deepEqual(m.unresolved.map(key).sort(), [...new Set(m.first.diagnostics.flatMap(d => d.needs ?? []).map(key))].sort());
}));

test3('the report names boxes as the page does', {skip}, () => live(row(194, '.label{hyphens:auto}'), async page => {
  const report = await analyzePage(page, wide);
  assert.equal(report.measurement.supplied.length, 1);
  assert.doesNotMatch(JSON.stringify(report), /__veriss/);
}));

test3('a class the page has does not take another box\'s measured width', {skip}, () => live(holding(500, '', `${label('Hi')}<span class="label __veriss-measured-0">Stroke color wide</span>`), async page => {
  const m = await outcome(page, wide);
  assert.equal(m.supplied.length, 2);
  assert.notEqual(m.supplied[0].minInlineSize, m.supplied[1].minInlineSize);
}));

test3('a shadow root attached while the page is measured drops the measurements', {skip}, () => live(row(300), async page => {
  const evaluate = page.evaluate.bind(page);
  let calls = 0;
  page.evaluate = async (...args) => { if (++calls === 3) await evaluate(() => { document.querySelector('.sw').attachShadow({mode: 'open'}).innerHTML = '<div style="width:900px">x</div>'; }); return evaluate(...args); };
  const m = await outcome(page, wide);
  assert.equal(m.outcome, 'unknown');
  assert.match(m.unresolved[0].reason, /changed/);
}));

test3('a contract the caller gave a box is not replaced by a measured one', {skip}, () => live(row(300), async page => {
  const given = {'P/0/0/0/0': {wrap: 'normal'}}, m = await outcome(page, {...wide, boxesByPath: given});
  assert.deepEqual(m.supplied, []);
  assert.match(m.unresolved[0].reason, /boxesByPath/);
}));

// #231: buttons without a px width, in the browser's own font and line height.
const uaOf = async page => (await page.evaluate(() => navigator.userAgent)).includes('Firefox') ? 'firefox' : browser.browserType().name() === 'webkit' ? (process.platform === 'darwin' ? 'webkit-macos' : 'webkit-linux') : 'chromium';
const buttons = (width, css = '') => row(width, css).replace(/<button>.*<\/button>/, '<button class="ok">Save changes</button><button class="no">Cancel</button>').replace('.sw button{flex:none;width:40px;padding:0;border:0}', '.sw button{flex:none}');
const fit = page => page.evaluate(() => { const r = document.querySelector('.row'); r.style.width = 'min-content'; const w = r.getBoundingClientRect().width; r.style.width = ''; return w; });

test3('text with line-height: normal is measured: the width does not depend on it', {skip}, () => withPage(row(194, '.label{line-height:normal}'), async page => {
  const m = await outcome(page, options);
  assert.equal(m.outcome, 'violated', JSON.stringify(m.unresolved));
  assert.equal(m.supplied[0].font.lineHeight, undefined);
}));

test3('buttons in the UA font are measured, and the row needs what it needs in the browser', {skip}, () => live(buttons(150), async page => {
  const report = await analyzePage(page, {...wide, ua: await uaOf(page)}), m = report.measurement;
  assert.deepEqual(m.supplied.map(s => s.box).sort(), ['.label', '.no', '.ok'], JSON.stringify(m.unresolved));
  assert.deepEqual(m.supplied.find(s => s.box === '.ok').font.ua, ['family', 'size']);
  assert.equal(m.outcome, 'violated', JSON.stringify(report.diagnostics));
  const d = report.diagnostics.find(x => x.code === 'E_LAYOUT_TRACKS' && x.box === '.row') ?? report.diagnostics.find(x => x.code === 'E_LAYOUT_TRACKS');
  assert.ok(Math.abs(d.witness.required - await fit(page)) < 1, `${d.message} vs ${await fit(page)}`);
}));

// (With a background: WebKit's native look has a height that is not modeled.)
test3('buttons that fit pass as observed', {skip}, () => live(buttons(400, '.sw button{background:#eee}'), async page => {
  const m = await outcome(page, {...wide, ua: await uaOf(page)});
  assert.equal(m.outcome, 'observed-pass', JSON.stringify(m.unresolved));
}));

for (const [name, css] of [['size', 'font-size:30px'], ['family', 'font-family:"Courier New"'], ['font', 'font:inherit']])
  test3(`a button whose ${name} is the author's at another width does not pass on the UA font's width`, {skip}, () => live(buttons(260, `@media(max-width:600px){.sw button{${css}}}`), async page => {
    const m = await outcome(page, {...ranged, ua: await uaOf(page)});
    assert.equal(m.outcome, 'unknown', JSON.stringify(m.violations));
  }));

test3('a button measured while a state gives it another font is refused', {skip}, () => live(buttons(400, '.ok:hover{font-size:30px}'), async page => {
  await page.hover('.ok');
  const m = await outcome(page, {...wide, ua: await uaOf(page)});
  assert.equal(m.outcome, 'unknown');
  assert.match(m.unresolved.find(u => u.box === '.ok').reason, /default font/);
}));

// The analysis takes Chromium's UA padding unless told otherwise; Firefox's button is 4px narrower.
test3('a button is not judged with another browser\'s UA padding', {skip}, () => live(buttons(400).replace('Save changes', 'Save'), async page => {
  await page.evaluate(w => { document.querySelector('.panel').style.width = `${w}px`; }, Math.ceil(await fit(page)) + 1);
  assert.equal(await over(page, 1280), 0);
  const m = await outcome(page, wide);
  if (browser.browserType().name() === 'chromium') return assert.equal(m.outcome, 'observed-pass', JSON.stringify(m.unresolved));
  assert.notEqual(m.outcome, 'violated', JSON.stringify(m.violations));
  if (m.outcome === 'unknown') assert.match(m.unresolved[0].reason, /ua: '/);
}));

// #231: a text field, a textarea and a range slider at the browser's default width.
const fieldRow = (width, css = '', html = '<input class="i" type="text">') => row(width, css).replace(/<button>.*<\/button>/, html).replace('.sw button{flex:none;width:40px;padding:0;border:0}', '.i{font:16px/20px Arial;padding:4px;border:1px solid #000}');
const fieldOf = m => m.unresolved.find(u => u.contract === 'control');

for (const [name, html, css] of [['a text field', '<input class="i" type="text">', ''], ['a number field with a value', '<input class="i" type="number" value="3">', ''], ['a textarea', '<textarea class="i"></textarea>', '.i{flex:none}'], ['a range slider', '<input class="i" type="range">', '.i{padding:0;border:0;margin:0}'], ['a content-box field', '<input class="i">', '.i{box-sizing:content-box}']])
  test3(`${name} is measured, and the row needs what it needs in the browser`, {skip}, () => live(fieldRow(700, css, html), async page => {
    const need = await fit(page), at = width => page.evaluate(w => { document.querySelector('.panel').style.width = `${w}px`; }, width);
    await at(Math.ceil(need) + 1);
    let m = await outcome(page, wide);
    assert.equal(m.outcome, 'observed-pass', JSON.stringify([m.unresolved, m.first.diagnostics]));
    assert.equal(m.supplied.find(s => s.box === '.i').source, 'box');
    await at(Math.floor(need) - 2);
    m = await outcome(page, wide);
    assert.equal(m.outcome, 'violated', JSON.stringify(m.unresolved));
    assert.ok(Math.abs(Math.max(...m.violations.filter(v => v.box === '.row').map(v => v.witness.required)) - need) < 1, `${need}`);
  }));

for (const [name, css, reason] of [['may be shrunk', '.i{min-width:0}', /shrink|min-width/], ['is capped', '.i{max-width:120px}', /max-width/], ['is stretched', '.sw{flex-direction:column}', /stretch/]])
  test3(`a field that ${name} is not on the screen at its default width`, {skip}, () => live(fieldRow(700, css), async page => {
    const m = await outcome(page, wide), left = fieldOf(m);
    assert.ok(!m.supplied.some(s => s.box === '.i'));
    if (left) assert.match(left.reason, reason);
    assert.notEqual(m.outcome, 'observed-pass');
  }));

for (const d of ['font-size:30px', 'padding:0 60px', 'letter-spacing:4px'])
  test3(`a field with another ${d.split(':')[0]} at another width does not pass on its measured width`, {skip}, () => live(fieldRow(700, `@media(max-width:600px){.i{${d}}}`), async page => {
    await page.evaluate(w => { document.querySelector('.panel').style.width = `${w}px`; }, Math.ceil(await fit(page)) + 5);
    assert.equal((await outcome(page, wide)).outcome, 'observed-pass');
    assert.equal((await outcome(page, ranged)).outcome, 'unknown');
  }));

test3('a field is not measured in a state or an animation that may change its width', {skip}, async () => {
  await live(fieldRow(700, '.i:focus{background:#eee}'), async page => {
    assert.equal((await outcome(page, wide)).outcome, 'observed-pass');
    await page.focus('.i');
    assert.match(fieldOf(await outcome(page, wide)).reason, /focus/);
  });
  await live(fieldRow(700, '.i{transition:padding 100s}.sw.on .i{padding:0 60px}'), async page => {
    await page.evaluate(() => { getComputedStyle(document.querySelector('.i')).paddingLeft; document.querySelector('.sw').classList.add('on'); });
    assert.match(fieldOf(await outcome(page, wide)).reason, /animation|transition/);
  });
});

// What the analysis does not hold in the style it compares: WebKit drops a field's native look, and 5px of its padding,
// for an author background or border of any value, and a system font is wider or narrower without optical sizing.
for (const [tag, css] of [...['border-radius:4px', 'border-style:solid', 'background-clip:padding-box', 'background:none', 'font-optical-sizing:none'].flatMap(d => [['input', d], ['textarea', d]]), ['button', 'font-optical-sizing:none'], ['span', 'font-optical-sizing:none'], ['span', '.panel font-optical-sizing:none']])
  for (const at of ['min-width:900px', 'max-width:600px']) test3(`${tag}: ${css} at ${at} only does not pass on the width at the other side`, {skip}, () => {
    const [, on = '.i', d] = /^(?:(\.panel) )?(.*)$/.exec(css), el = tag === 'input' ? '<input class="i">' : `<${tag} class="i">${tag === 'textarea' ? '' : 'Waffle AVAT 1171'}</${tag}>`;
    return live(`<style>*{box-sizing:border-box}body{margin:0;font:16px/20px ${tag === 'span' ? 'system-ui' : 'Arial'}}.panel{display:flex}.i{flex:none}@media(${at}){${on}{${d}}}</style><body><div class="panel">${el}</div></body>`, async page => {
      const widthAt = async w => { await page.setViewportSize({width: w, height: 720}); return page.evaluate(() => document.querySelector('.i').getBoundingClientRect().width); };
      const need = Math.max(await widthAt(375), await widthAt(1280));
      await page.evaluate(w => { document.querySelector('.panel').style.width = `${w}px`; }, need - 0.7);
      assert.notEqual((await outcome(page, {...ranged, ua: await uaOf(page)})).outcome, 'observed-pass');
    });
  });

test3('a condition is seen in nested CSS and in a sheet\'s media, and a supports rule is none', {skip}, async () => {
  const page = (css, media = '') => `<style>*{box-sizing:border-box}.panel{display:flex;width:700px}.i{flex:none}</style><style${media}>${css}</style><body style="margin:0"><div class="panel"><input class="i"></div></body>`;
  const reasons = async (css, media) => live(page(css, media), async p => (await outcome(p, {...ranged, ua: await uaOf(p)})).unresolved.map(u => u.reason));
  for (const css of ['.i{@media(min-width:900px){border-radius:4px}}', '.panel{@media(min-width:900px){& .i{border-radius:4px}}}', '.panel{.i{@media(min-width:900px){border-radius:4px}}}'])
    assert.match((await reasons(css)).join(), /border-.*radius is set under a condition/, css);
  assert.match((await reasons('.i{border-radius:4px}', ' media="(min-width:900px)"')).join(), /under a condition/);
  for (const css of ['@supports(display:grid){.i{border-radius:4px}}', '@layer a{.i{border-radius:4px}}', '@media(min-width:900px){.other{border-radius:4px}}', '.panel{@media(min-width:900px){& .other{border-radius:4px}}}'])
    assert.doesNotMatch((await reasons(css)).join(), /under a condition/, css);
});

// A box that is not drawn at the measured viewport has no width there, not a width of 0.
for (const [name, el] of [['input', '<input class="i">'], ['textarea', '<textarea class="i"></textarea>'], ['range', '<input class="i" type="range">'], ['button', '<button class="i">Waffle AVAT</button>'], ['span', '<span class="i">Waffle AVAT</span>']])
  for (const hidden of ['.i', '.sw']) test3(`${name}: hidden (${hidden}) at the measured viewport, it does not pass where it is shown`, {skip}, () =>
    live(`<style>*{box-sizing:border-box}body{margin:0;font:16px/20px Arial}.panel{width:30px}.sw{display:flex}.i{flex:none;font:16px/20px Arial;padding:4px;border:1px solid #000;margin:0}@media(min-width:900px){${hidden}{display:none}}</style><body><div class="panel"><div class="sw">${el}</div></div></body>`, async page => {
      const m = await outcome(page, {...ranged, ua: await uaOf(page)});
      assert.ok(!/pass|verified/.test(m.outcome), JSON.stringify(m.supplied));
      assert.ok(!m.supplied.some(s => s.control?.inlineSize === 0));
    }));

test3('a font shorthand in a media query does not stop the text from being measured, unless it resets the optical sizing', {skip}, async () => {
  const page = css => `<style>*{box-sizing:border-box}body{margin:0}.panel{display:flex;width:300px}.i{flex:none;font:16px/20px Arial}${css}@media(min-width:900px){body,.i{font:16px/20px Arial}}</style><body><div class="panel"><span class="i">Waffle AVAT</span></div></body>`;
  const run = css => live(page(css), async p => outcome(p, {...ranged, ua: await uaOf(p)}));
  assert.equal((await run('')).outcome, 'observed-pass');
  assert.match((await run('.i{font-optical-sizing:none}')).unresolved.map(u => u.reason).join(), /font-optical-sizing/);
  const inline = await live(page('').replace('<span class="i">', '<span class="i" style="font-optical-sizing:none">'), async p => outcome(p, {...ranged, ua: await uaOf(p)}));
  assert.match(inline.unresolved.map(u => u.reason).join(), /font-optical-sizing/);
});

// #231: flex: 1 without min-width: 0. The field cannot shrink below its default width, which is not on the screen.
const growing = (width, css = '', html) => fieldRow(width, `.sw,.i{flex:1}${css}`, html);
for (const [name, html, css] of [['a text field', '<input class="i" type="text">', ''], ['a field in the browser\'s own font and look', '<input type="search" style="flex:1">', ''], ['a number field', '<input class="i" type="number" value="3">', ''], ['a range slider', '<input class="i" type="range">', '.i{padding:0;border:0;margin:0}'], ['a field with a border radius of 0', '<input type="text" class="r">', '.r{flex:1;border-radius:0}']])
  test3(`flex: 1, ${name}: the row needs what it needs in the browser`, {skip}, () => live(growing(700, css, html), async page => {
    const need = await fit(page), at = width => page.evaluate(w => { document.querySelector('.panel').style.width = `${w}px`; }, width), contexts = browser.contexts().length, opts = {...wide, ua: await uaOf(page)};
    let m = await outcome(page, opts);
    assert.equal(m.outcome, 'observed-pass', JSON.stringify([m.unresolved, m.first.diagnostics]));
    assert.equal(m.supplied.find(s => s.control).source, 'copy');
    await at(Math.ceil(need) + 1);
    assert.equal((await outcome(page, opts)).outcome, 'observed-pass');
    await at(Math.floor(need) - 2);
    m = await outcome(page, opts);
    assert.equal(m.outcome, 'violated', JSON.stringify(m.unresolved));
    assert.ok(Math.abs(Math.max(...m.violations.filter(v => v.box === '.row').map(v => v.witness.required)) - need) < 1, `${need}`);
    assert.equal(browser.contexts().length, contexts, 'the context it measured in is closed');
  }));

for (const [name, css, html, reason] of [
  ['a web font', '@font-face{font-family:Web;src:local("Arial")}.i{font-family:Web,Arial}', undefined, /font/],
  ['a datalist', '', '<input class="i" list="l"><datalist id="l"></datalist>', /datalist/],
  ['a date field', '', '<input class="i" type="date">', /locale|grow/],
  ['a right-to-left field', '.i{direction:rtl}', undefined, /direction/],
  ['a rule for a part of the field', '.i::-webkit-inner-spin-button{margin:9px}', '<input class="i" type="number">', /inner-spin-button/],
]) test3(`flex: 1: ${name} is not copied`, {skip}, () => live(growing(700, css, html), async page => {
  const m = await outcome(page, wide), left = fieldOf(m);
  assert.ok(!m.supplied.some(s => s.control));
  // (Firefox does not know the -webkit- pseudo-element: its rule is dropped there.)
  if (left) assert.match(left.reason, reason);
  assert.equal(m.outcome, 'unknown');
}));

test3('flex: 1: a page whose browser cannot open another context says so', {skip}, () => live(growing(700), async page => {
  const other = new Proxy(page, {get: (p, k) => k === 'context' ? () => ({browser: () => null}) : typeof p[k] === 'function' ? p[k].bind(p) : p[k]});
  assert.match(fieldOf(await outcome(other, wide)).reason, /context/);
}));

test3('flex: 1: analyzeLocator measures the field too', {skip}, () => live(growing(700), async page => {
  const m = (await analyzeLocator(page.locator('.row'), {...wide, ua: await uaOf(page)})).measurement;
  assert.equal(m.outcome, 'observed-pass', JSON.stringify(m.unresolved));
}));
