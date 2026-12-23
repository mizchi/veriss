// Critical CSS (src/critical.mjs): the rules a page's first view needs in the smartphone and PC ranges. Everything not
// proven to stay out of the first view is kept; e2e/layout-critical-css.spec.mjs checks the first views in three browsers.
import {test} from 'vite-plus/test';
import assert from 'node:assert/strict';
import {extractCriticalCSS, firstViewProfiles} from '../src/critical.mjs';

const page = body => `<!doctype html><html lang="en"><body>${body}</body></html>`;
const landing = page('<header class="site"><nav class="nav"></nav></header><section class="hero"></section><section class="features"><div class="card"></div></section><footer class="foot"></footer>');
const base = '*{margin:0}.site{height:64px;background:#123}.nav{height:64px}.hero{height:480px;background:#eef}.features{height:900px}.card{height:200px;margin:40px;background:#ddd}.foot{height:300px;background:#222}';
const keptOf = r => Object.fromEntries(r.elements.map(e => [e.classes[0] ?? e.tag, e.critical]));

test('the rules of elements below the fold in every viewport go to the rest, with their at-rules', () => {
  const r = extractCriticalCSS(landing, {css: `${base}.card:hover{background:#ccc}@media (min-width:1280px){.hero{height:600px}.foot{height:200px}}@font-face{font-family:X;src:url(x.woff2)}`});
  assert.deepEqual(r.profiles.map(p => p.status), ['verified', 'verified']);
  assert.equal(keptOf(r).foot, false);
  for (const name of ['site', 'nav', 'hero', 'features', 'card', 'body', 'html']) assert.equal(keptOf(r)[name], true, name);
  assert.ok(!r.css.includes('.foot'));
  assert.match(r.rest, /^\.foot\{height:300px;background:#222\}@media \(min-width:1280px\)\{\.foot\{height:200px\}\}$/);
  // A state rule of a critical element, the media rule around a critical declaration and @font-face stay.
  assert.match(r.css, /\.card:hover\{/); assert.match(r.css, /@media \(min-width:1280px\)\{\.hero\{height:600px\}\}/); assert.match(r.css, /@font-face/);
  assert.equal(r.dropped, 2);
});

test('a box that may start in the first view in some viewport is kept (the card at 584px: in view at 932px tall)', () => {
  const r = extractCriticalCSS(landing, {css: base});
  assert.equal(keptOf(r).card, true);
  assert.match(r.elements.find(e => e.classes[0] === 'card').reason, /may start in the first view/);
  // With a taller hero the card starts below 932px on phones and 1080px on PCs: dropped.
  assert.equal(keptOf(extractCriticalCSS(landing, {css: `${base}.hero{height:1100px}`})).card, false);
});

test('what is not proven to stay out of the first view is kept', () => {
  // A flex sibling below the fold: its size can change the sizes of the items above it.
  const flex = extractCriticalCSS(page('<div class="row"><div class="a"></div><div class="b"></div></div><div class="tail"></div>'),
    {css: '*{margin:0}.row{display:flex;flex-direction:column;height:3000px}.a{height:100px}.b{height:2000px;margin-top:900px}.tail{height:100px}'});
  assert.equal(keptOf(flex).b, true); assert.match(flex.elements.find(e => e.classes[0] === 'b').reason, /not in plain block flow/);
  // A background gradient on an ancestor sizes with its height: what is below changes the colours above.
  const gradient = extractCriticalCSS(landing, {css: `${base}body{background:linear-gradient(#fff,#000)}`});
  assert.equal(keptOf(gradient).foot, true); assert.match(gradient.elements.find(e => e.classes[0] === 'foot').reason, /paints a background/);
  // A hidden menu has no box: its display: none rule must be in the critical CSS.
  const menu = extractCriticalCSS(page('<div class="top"></div><div class="menu"></div><div class="foot"></div>'), {css: '*{margin:0}.top{height:2000px}.menu{display:none}.menu:hover{color:red}.foot{height:10px}'});
  assert.equal(keptOf(menu).menu, true); assert.match(menu.css, /\.menu\{display:none\}/); assert.equal(keptOf(menu).foot, false);
  // An Unknown layout keeps everything (here: text the analysis has no measurement for).
  const text = extractCriticalCSS(page('<p class="t">Some text</p><div class="foot"></div>'), {css: '*{margin:0}.t{font-size:16px}.foot{height:10px;margin-top:3000px}'});
  assert.ok(text.profiles.some(p => p.status === 'unknown'));
  assert.equal(text.dropped, 0); assert.equal(text.rest, '');
  // A selector the analysis cannot match is kept.
  const odd = extractCriticalCSS(landing, {css: `${base}.foot:has(> .x:hover) ~ .y{color:red}`});
  assert.match(odd.css, /:has/);
});

test('viewport units bring the classic PC scrollbars into the analysis (vw includes the scrollbar)', () => {
  assert.equal(firstViewProfiles.find(p => p.name === 'pc').viewport.min, 1263);
  const r = extractCriticalCSS(landing, {css: `${base}.hero{height:30vw}`});
  // Classic scrollbars on a page taller than the viewport need overflow-y on html to be laid out: Unknown, all kept.
  assert.equal(r.profiles.find(p => p.name === 'pc').status, 'unknown');
  assert.equal(keptOf(r).foot, true);
});

// Text: measured with the font files; a free string laid out empty (the least it takes: a longer one only pushes down).
import {loadTextMetrics} from '../src/text-node.mjs';
import { fileURLToPath } from 'node:url';
const fonts = {Roboto: {file: fileURLToPath(new URL('../text-metrics/fixtures/roboto-variable.ttf', import.meta.url))}};
const textMetrics = await loadTextMetrics({fonts});
const type = 'font-family:Roboto;font-size:16px;line-height:24px;font-weight:400';
const article = (middle = '') => page(`<h1 class="title">A heading that wraps on narrow phones</h1><p class="lead">Some text in the first view, measured with the font file.</p>${middle}<div class="gap"></div><footer class="foot">Below the fold</footer>`);
const articleCSS = `*{margin:0}body{${type}}.title{font-size:32px;line-height:40px}.gap{height:1100px}.foot{background:#222;color:#fff}.free{background:#eee}`;

test('text is measured with the font files and laid out at the size its characters need', () => {
  const r = extractCriticalCSS(article(), {css: articleCSS, textMetrics, fonts});
  assert.deepEqual(r.profiles.map(p => p.status), ['verified', 'verified'], JSON.stringify(r.profiles));
  assert.equal(r.texts.length, 3);
  assert.ok(r.texts.every(t => /measured with Roboto/.test(t.sized)), JSON.stringify(r.texts));
  assert.equal(keptOf(r).foot, false); assert.equal(keptOf(r).title, true); assert.equal(keptOf(r).lead, true);
  assert.ok(!r.css.includes('.foot{')); assert.match(r.rest, /\.foot\{/);
  // Without the font file the text is not measured: Unknown, everything kept.
  const none = extractCriticalCSS(article(), {css: articleCSS});
  assert.ok(none.texts.every(t => /not measured/.test(t.sized)));
  assert.ok(none.profiles.every(p => p.status === 'unknown'));
  // Everything kept but the rule no element matches (.free is not on this page).
  assert.equal(keptOf(none).foot, true); assert.equal(none.rest, '.free{background:#eee}');
});

test('a free string is laid out empty: what follows it may only be pushed further down', () => {
  // Free text above the gap: the footer is below the fold even with the text empty, so it is still dropped.
  const free = extractCriticalCSS(article('<p class="free" data-veriss="text: free">{comment}</p>'), {css: articleCSS, textMetrics, fonts});
  assert.match(free.texts.find(t => /free/.test(t.sized)).sized, /laid out empty/);
  assert.equal(keptOf(free).foot, false); assert.equal(keptOf(free).free, true);
  // An adapter's '…' (an expression's value) is free too.
  assert.ok(extractCriticalCSS(article('<p class="free">…</p>'), {css: articleCSS, textMetrics, fonts}).texts.some(t => /free/.test(t.sized)));
  // In a block container that centres its content, a longer text moves what is before it up: not plain block flow.
  const centred = extractCriticalCSS(page('<div class="box"><div class="late"></div><p class="free" data-veriss="text: free">{x}</p></div>'),
    {css: `*{margin:0}body{${type}}.box{height:3000px;align-content:end}.late{height:10px}`, textMetrics, fonts});
  assert.equal(keptOf(centred).late, true); assert.match(centred.elements.find(e => e.classes[0] === 'late').reason ?? '', /first view|not in plain block flow/);
});

test('the optional first-view trace links CSS source locations and shift triggers to box paths', () => {
  const html = page('<div class="banner"></div><div class="story" data-veriss="noshift: story"></div><footer></footer>');
  const css = '*{margin:0}\n.banner{height:80px}\n@media (min-width:320px){\n.banner:hover{height:100px}}\n.story{height:1200px}\nfooter{height:20px}\n@font-face{font-family:X;src:url(x.woff2)}';
  const original = extractCriticalCSS(html, {css});
  const {criticalPath, ...result} = extractCriticalCSS(html, {css, explain: true});
  assert.deepEqual(result, original);
  const story = result.elements.find(e => e.classes.includes('story')).path;
  const banner = result.elements.find(e => e.classes.includes('banner')).path;
  assert.deepEqual(criticalPath.rules.find(r => r.rule === '.banner:hover'),
    {rule: '.banner:hover', line: 4, column: 1, context: ['@media (min-width:320px)'], paths: [banner]});
  assert.ok(!criticalPath.rules.some(r => r.rule === 'footer'));
  assert.equal(criticalPath.rules.at(-1).rule, '@font-face');
  assert.equal(criticalPath.rules.at(-1).paths, null);
  const [contract] = criticalPath.contracts;
  assert.deepEqual([contract.name, contract.path], ['story', story]);
  assert.deepEqual(contract.candidates.map(c => [c.profile, c.code, c.triggerPath]), [
    ['smartphone', 'E_LAYOUT_HOVER_SHIFT', banner], ['pc', 'E_LAYOUT_HOVER_SHIFT', banner]]);
  assert.match(contract.candidates[0].message, /reserve the space/);
});

test('a rule kept conservatively is distinguishable from a known match', () => {
  const css = base + '.foot:has(> .x:hover) ~ .y{color:red}';
  const {criticalPath} = extractCriticalCSS(landing, {css, explain: true});
  assert.equal(criticalPath.rules.at(-1).paths, null);
});

test('first mention of a named layer sets precedence even if its only rule is deferred', () => {
  const {css, rest} = extractCriticalCSS(landing, {css: base + '@layer a{.foot{color:red}}@layer b{.hero{color:blue}}@layer a{.hero{color:red}}'});
  assert.match(css, /@layer a\{\}@layer b/);
  assert.match(rest, /@layer a\{\.foot/);
});

test('retain paint rules for inline SVG contents, including a referenced definition in another SVG', () => {
  const html = page('<svg width="40" height="40"><use href="#mark"></use></svg><svg><defs><g id="mark"><rect class="ink"/></g></defs></svg>');
  const rules = '.ink{fill:red}#mark rect{stroke:blue}body:has(.ink){background:tan}';
  const {css, rest} = extractCriticalCSS(html, {css: rules + '.never{color:green}'});
  assert.equal(css, rules);
  assert.equal(rest, '.never{color:green}');
});

test('focus layout warnings join the named shifted box when accessibility analysis is requested', () => {
  const html = page('<div class="trigger" tabindex="0" role="button" aria-label="More"></div><div data-veriss="noshift: story"></div>');
  const css = '*{margin:0}.trigger{height:30px}.trigger:focus{height:45px}[data-veriss]{height:80px}';
  const {criticalPath} = extractCriticalCSS(html, {css, explain: true, accessibility: true});
  assert.ok(criticalPath.contracts[0].candidates.some(c => c.code === 'W_LAYOUT_FOCUS_SHIFT' && c.triggerPath === 'page/0/0'));
});

test('a width query can reopen an already ordered layer for ordinary style rules', () => {
  const sheet = '@layer a,b;@layer b{.hero{height:1200px!important}}@media (min-width:320px){@layer a{.hero{height:200px!important}}}';
  const run = css => extractCriticalCSS(landing, {css: base + css, profiles: [firstViewProfiles[0]]});
  const active = run(sheet);
  assert.equal(active.profiles[0].status, 'verified');
  assert.equal(keptOf(active).card, true);
  assert.equal(keptOf(run(sheet.replace('320px', '600px'))).card, false);
  assert.ok(run(sheet.replace('@layer a,b;', '')).profiles[0].unknown.some(d => d.code === 'U_LAYOUT_LAYER'));
});

test('a paint server can inherit a value from a below-fold HTML ancestor', () => {
  const html = page('<svg width="32" height="32"><rect width="32" height="32" fill="url(#g)"/></svg><div class="gap"></div><div class="palette"><svg width="32" height="32"><defs><linearGradient id="g"><stop stop-color="currentColor"/></linearGradient></defs></svg></div>');
  const css = '*{margin:0}svg{display:block}.gap{height:1500px}.palette{color:red}';
  const result = extractCriticalCSS(html, {css});
  assert.match(result.css, /\.palette\{color:red\}/);
  assert.equal(keptOf(result).palette, false); // the rule paints another box through the SVG reference
});

test('SVG DOM content determines :empty even though its children have no layout boxes', () => {
  const state = 'svg:not(:empty) + .banner{height:32px;background:red}';
  const css = '*{margin:0}svg{display:block}.banner{height:2000px}' + state + '.story{height:32px;background:blue}';
  for (const [content, nonempty] of [['', false], ['<!--comment-->', false], ['<rect/>', true], ['<title/>', true], [' ', true], ['text', true]]) {
    const html = page(`<svg width="24" height="24">${content}</svg><div class="banner"></div><div class="story"></div>`);
    const r = extractCriticalCSS(html, {css});
    assert.equal(r.css.includes(state), nonempty, content);
    assert.equal(keptOf(r).story, nonempty, content);
  }
});

test('ink outside a below-fold border box depends on its position and content', () => {
  const profile = {name: 'fold', viewport: {min: 320, max: 320, height: {min: 300, max: 300}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]};
  const source = page('<div class="lead"></div><div class="gap"></div><div class="ink"><div class="body"></div></div><div class="later"></div>');
  const base = '*{margin:0}.lead{height:301px}.gap{height:6px}.ink{background:red}.body{height:32px}.later{height:100px}';
  for (const declaration of ['box-shadow:0 -18px 0 blue', 'outline:12px solid blue', 'filter:drop-shadow(0 -18px 0 blue)']) {
    for (const inline of [true, false]) {
      const html = inline ? source.replace('class="ink"', `class="ink" style="${declaration}"`) : source;
      const css = base + (inline ? '' : `@media (min-width:320px){.ink{${declaration}}}`);
      const r = extractCriticalCSS(html, {css, explain: true, profiles: [profile]});
      assert.equal(r.profiles[0].status, 'verified');
      assert.deepEqual([keptOf(r).gap, keptOf(r).ink, keptOf(r).body, keptOf(r).later], [true, true, true, false], declaration);
      assert.match(r.rest, /^\.later\{/);
    }
  }
  const svg = '<svg width="50" height="20" style="display:block;overflow:visible"><rect width="50" height="20" style="filter:drop-shadow(0 -18px 0 blue)"/></svg>';
  const graphic = extractCriticalCSS(page('<div class="lead"></div><div class="gap"></div>' + svg + '<div class="later"></div>'), {css: base, profiles: [profile]});
  assert.equal(keptOf(graphic).gap, true);
  assert.equal(keptOf(graphic).later, false);
  for (const declaration of ['box-shadow:none', 'box-shadow:inset 0 12px blue, 0 2px red inset', 'outline:none', 'filter:none']) {
    const r = extractCriticalCSS(source, {css: base + `.ink{${declaration}}`, profiles: [profile]});
    assert.equal(keptOf(r).gap, false, declaration);
    assert.equal(keptOf(r).ink, false, declaration);
  }
});
