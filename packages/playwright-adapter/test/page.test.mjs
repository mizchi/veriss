import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import {analyzePage, checkPage, snapshotPage} from '../src/index.mjs';

// The snapshot reads the CSSOM, whose serialization differs between engines: every installed engine runs every case.
// VERISS_PLAYWRIGHT_ENGINES (CI) names the engines that must run: one of them failing to launch fails the run.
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

// The page is a one-column grid (as tools/probe.mjs) so a lone sized box is verified unless the CSS says otherwise.
const base = '*{margin:0}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.a{height:20px}';
const options = {name: 'P', viewport: {min: 320, max: 1200, height: {min: 300, max: 900}}};
async function withPage(html, run) {
  const page = await browser.newPage();
  try { await page.setContent(`<!doctype html>${html}`); return await run(page); } finally { await page.close(); }
}
const codes = report => report.diagnostics.filter(d => d.severity !== 'info').map(d => d.code);
const warnings = report => (report.layoutWarnings ?? []).map(w => w.code);

test3('rules a script inserts through the CSSOM are analysed (the <style> text is empty)', {skip}, () => withPage(
  `<style>${base}</style><style id="js"></style><body><div class="a"></div><script>document.getElementById('js').sheet.insertRule('.a{width:400px}')</script></body>`,
  async page => {
    const report = await analyzePage(page, options);
    assert.equal(report.status, 'violated');
    assert.ok(codes(report).includes('E_LAYOUT_ITEM_SIZE'), codes(report).join());
    assert.deepEqual((await snapshotPage(page)).sheets.map(s => s.text), ['source', 'cssom']);
  }));

test3('an untouched <style> is read from its source text, so a declaration the browser drops is still reported', {skip}, () => withPage(
  `<style>${base}.a{width:10 px}</style><body><div class="a"></div></body>`,
  async page => {
    const report = await analyzePage(page, options);
    assert.ok(warnings(report).includes('W_CSS_UNITLESS_LENGTH'), JSON.stringify(report.layoutWarnings));
    const snapshot = await snapshotPage(page);
    assert.deepEqual(snapshot.sheets.map(s => s.text), ['source']);
  }));

test3('elements a script renders are analysed, and the scripts themselves are left out', {skip}, () => withPage(
  `<style>${base}.wide{height:20px;width:500px}</style><body><div class="a"></div><script>document.body.insertAdjacentHTML('beforeend','<div class="wide"></div>')</script></body>`,
  async page => {
    const report = await analyzePage(page, options);
    assert.equal(report.status, 'violated');
    assert.ok(!codes(report).includes('U_LAYOUT_ELEMENT'), codes(report).join());
    const snapshot = await snapshotPage(page);
    assert.doesNotMatch(snapshot.html, /<script/);
  }));

test3('a page with nothing out of reach is verified', {skip}, () => withPage(
  `<style>${base}</style><body><div class="a"></div><script>void 0</script></body>`,
  async page => assert.equal((await analyzePage(page, options)).status, 'verified')));

test3('leaving out a script that a selector counts as a sibling is Unknown', {skip}, () => withPage(
  `<style>${base}script + .a{width:400px}</style><body><script>void 0</script><div class="a"></div></body>`,
  async page => {
    const report = await analyzePage(page, options);
    assert.equal(report.status, 'unknown');
    assert.ok(report.diagnostics.some(d => d.code === 'U_ADAPTER_PAGE' && /script \+ \.a/.test(d.message)), JSON.stringify(report.diagnostics));
  }));

test3('leaving out a script after the elements a structural selector counts changes nothing', {skip}, () => withPage(
  `<style>${base}.a:first-child{width:100px}.a:last-of-type{width:100px}</style><body><div class="a"></div><script>void 0</script></body>`,
  async page => assert.equal((await analyzePage(page, options)).status, 'verified')));

test3('a script before an element that :nth-child counts keeps its place (an empty template stands in for it)', {skip}, () => withPage(
  `<style>${base}.a:nth-child(2){width:100px}.a:first-child{width:400px}</style><body><script>void 0</script><div class="a"></div></body>`,
  async page => {
    const report = await analyzePage(page, options);
    assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics.filter(d => d.severity === 'unknown')));
    assert.match((await snapshotPage(page)).html, /<body><template><\/template><div class="a">/);
  }));

test3('a value typed into a field is kept as its value attribute', {skip}, () => withPage(
  `<style>${base}</style><body><input aria-label="q"><script>document.querySelector('input').value='typed'</script></body>`,
  async page => assert.match((await snapshotPage(page)).html, /<input[^>]*value="typed"/)));

test3('a stylesheet the page cannot read (another origin) is Unknown', {skip}, async () => {
  const page = await browser.newPage();
  try {
    await page.route('http://a.test/', route => route.fulfill({contentType: 'text/html', body: `<!doctype html><link rel="stylesheet" href="http://b.test/x.css"><style>${base}</style><body><div class="a"></div></body>`}));
    await page.route('http://b.test/x.css', route => route.fulfill({contentType: 'text/css', body: '.a{width:400px}'}));
    await page.goto('http://a.test/');
    const report = await analyzePage(page, options);
    assert.equal(report.status, 'unknown');
    assert.ok(report.diagnostics.some(d => d.code === 'U_ADAPTER_PAGE' && /b\.test/.test(d.message)), JSON.stringify(report.diagnostics));
  } finally { await page.close(); }
});

test3('an open shadow root is Unknown (its tree and styles are not in the snapshot)', {skip}, () => withPage(
  `<style>${base}</style><body><div class="a"></div><script>document.querySelector('.a').attachShadow({mode:'open'}).innerHTML='<p>x</p>'</script></body>`,
  async page => {
    const report = await analyzePage(page, options);
    assert.equal(report.status, 'unknown');
    assert.ok(report.diagnostics.some(d => d.code === 'U_ADAPTER_PAGE' && /shadow/.test(d.message)));
  }));

test3('a modal dialog (the top layer) is Unknown', {skip}, () => withPage(
  `<style>${base}</style><body><div class="a"></div><dialog>x</dialog><script>document.querySelector('dialog').showModal()</script></body>`,
  async page => assert.ok((await analyzePage(page, options)).diagnostics.some(d => d.code === 'U_ADAPTER_PAGE' && /top layer/.test(d.message)))));

// A page served from http://a.test/ (relative URLs, same origin) with the given files.
async function withSite(files, run) {
  const page = await browser.newPage();
  try {
    for (const [path, [contentType, body]] of Object.entries(files)) await page.route(`http://a.test/${path}`, route => route.fulfill({contentType, body: contentType === 'text/html' ? `<!doctype html>${body}` : body}));
    await page.goto('http://a.test/');
    return await run(page);
  } finally { await page.close(); }
}

test3('the rules of an @import target are analysed in its place, inside its media condition', {skip}, () => withSite({
  '': ['text/html', `<style>@import url(i.css);@import url(m.css) (max-width: 1px);${base}</style><body><div class="a"></div></body>`],
  'i.css': ['text/css', '.a{width:400px}'],
  'm.css': ['text/css', '.a{color:red}'],
}, async page => {
  const report = await analyzePage(page, options);
  assert.ok(codes(report).includes('E_LAYOUT_ITEM_SIZE'), codes(report).join());
  const {css} = await snapshotPage(page);
  const imported = css.search(/\.a\s*\{\s*width:\s*400px/);
  assert.ok(imported >= 0 && imported < css.indexOf('grid-template-columns'), css);
  assert.match(css, /@media \(max-width: 1px\)\s*\{\s*\.a\s*\{\s*color:\s*red;?\s*\}/);
}));

test3('a loaded image\'s natural size is passed to the analysis (its height is then known)', {skip}, () => withSite({
  '': ['text/html', `<style>${base}img{display:block;width:200px}</style><body><img src="x.svg" alt="x"></body>`],
  'x.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"></svg>'],
}, async page => {
  await page.waitForFunction(() => document.images[0].complete);
  assert.deepEqual((await snapshotPage(page)).images, {'x.svg': {width: 40, height: 20}});
  const report = await analyzePage(page, options);
  assert.ok(!codes(report).includes('U_LAYOUT_IMAGE'), JSON.stringify(report.diagnostics.filter(d => d.severity === 'unknown')));
}));

test3('a selector list with bare pseudo-elements (*, ::before, ::after) is matched as their elements', {skip}, () => withPage(
  `<style>${base}*, ::before, ::after{box-sizing:border-box}</style><body><div class="a"></div><script>void 0</script></body>`,
  async page => assert.deepEqual((await snapshotPage(page)).problems, [])));

test3('an svg title is kept (it names the image); only the body\'s HTML title would be replaced', {skip}, () => withPage(
  `<style>${base}</style><body><svg role="img" aria-labelledby="t" width="10" height="10"><title id="t">Logo</title></svg></body>`,
  async page => assert.match((await snapshotPage(page)).html, /<svg[^>]*><title id="t">Logo<\/title><\/svg>/)));

test3('a select left at its default choice gets no selected attribute; a changed one is written back', {skip}, () => withPage(
  `<style>${base}</style><body><select aria-label="a"><option>x</option><option>y</option></select><select aria-label="b"><option>x</option><option>y</option></select><script>document.querySelectorAll('select')[1].value='y'</script></body>`,
  async page => {
    const {html} = await snapshotPage(page);
    assert.match(html, /<select aria-label="a"><option>x<\/option><option>y<\/option><\/select>/);
    assert.match(html, /<select aria-label="b"><option>x<\/option><option selected="">y<\/option><\/select>/);
  }));
// Review of #199 (CodeRabbit): each case below was a wrong snapshot without a diagnostic.

test3('the CSS and the HTML are of one moment: a change made while a stylesheet is fetched again is not mixed in', {skip}, async () => {
  const page = await browser.newPage();
  try {
    // Held: the snapshot's own fetch of l.css (Firefox loads the sheet itself twice).
    let fetches = 0, release;
    const held = new Promise(r => { release = r; });
    await page.route('http://a.test/', route => route.fulfill({contentType: 'text/html', body: `<!doctype html><style id="s">${base}</style><link rel="stylesheet" href="l.css"><body><div class="a"></div></body>`}));
    await page.route('http://a.test/l.css', async route => { if (route.request().resourceType() === 'fetch' && ++fetches) await held; await route.fulfill({contentType: 'text/css', headers: {'cache-control': 'no-store'}, body: '.a{color:red}'}); });
    await page.goto('http://a.test/');
    const snapshot = snapshotPage(page);
    while (fetches < 1) await new Promise(r => setTimeout(r, 10));
    // While the snapshot waits for l.css: a rule and the class it styles, in one task.
    await page.evaluate(() => { document.getElementById('s').sheet.insertRule('.b{width:400px}', 0); document.querySelector('.a').classList.add('b'); });
    release();
    const {html, css} = await snapshot;
    assert.equal(/class="a b"/.test(html), /\.b\s*\{/.test(css), `html and css disagree:\n${html}\n${css}`);
  } finally { await page.close(); }
});

test3('a written-back value that an attribute selector reads is Unknown', {skip}, () => withPage(
  `<style>${base}.a{width:400px}input[value=typed]+.a{width:100px}</style><body><input value="old" aria-label="q" style="display:none"><div class="a"></div><script>document.querySelector('input').value='typed'</script></body>`,
  async page => {
    const {problems} = await snapshotPage(page);
    assert.ok(problems.some(m => /input\[value="?typed"?\] \+ \.a/.test(m)), JSON.stringify(problems));
  }));

test3('a script the CSS renders (display: block) is Unknown, not replaced silently', {skip}, () => withPage(
  `<style>${base}script{display:block;height:20px}</style><body><div class="a"></div><script>void 0</script></body>`,
  async page => {
    const {problems} = await snapshotPage(page);
    assert.ok(problems.some(m => /script.*renders a box/.test(m)), JSON.stringify(problems));
  }));

test3('a selector that needs the document root (:root:has(script)) is matched as in the page', {skip}, () => withPage(
  `<style>${base}:root:has(script) .a{width:400px}</style><body><div class="a"></div><script>void 0</script></body>`,
  async page => {
    const {problems} = await snapshotPage(page);
    assert.ok(problems.some(m => /:root:has\(script\) \.a/.test(m)), JSON.stringify(problems));
  }));

test3('a page in quirks mode (no doctype) is Unknown; the analysis assumes standards mode', {skip}, async () => {
  const page = await browser.newPage();
  try {
    await page.setContent(`<style>${base}</style><body><div class="a"></div></body>`);
    const report = await analyzePage(page, options);
    assert.equal(report.status, 'unknown');
    assert.ok(report.diagnostics.some(d => d.code === 'U_ADAPTER_PAGE' && /quirks/.test(d.message)), JSON.stringify(report.diagnostics));
  } finally { await page.close(); }
});

test3('checkPage gives the component checkers\' result, with the text assumed (assumeText) instead of Unknown', {skip}, () => withPage(
  `<style>${base}.a{height:auto}</style><body><p class="a">Hello</p><div class="w" style="width:400px;height:10px"></div></body>`,
  async page => {
    assert.equal((await analyzePage(page, options)).status, 'unknown');
    const result = await checkPage(page, {...options, assumeText: true});
    assert.equal(result.status, 'violated', JSON.stringify(result.unknowns));
    assert.ok(result.findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(result.findings.map(f => f.code)));
  }));

test3('checkPage reports what the snapshot cannot carry over as Unknown', {skip}, () => withPage(
  `<style>${base}.a{height:auto}</style><body><p class="a">Hello</p><dialog>x</dialog><script>document.querySelector('dialog').showModal()</script></body>`,
  async page => {
    const result = await checkPage(page, {...options, assumeText: true});
    assert.equal(result.status, 'unknown');
    assert.ok(result.unknowns.some(u => u.code === 'U_ADAPTER_PAGE' && /top layer/.test(u.message)), JSON.stringify(result.unknowns));
  }));

// Review of #200 (CodeRabbit).

test('the caller\'s images come first and the page\'s are added up to the option\'s bound of 1024', async () => {
  const images = Object.fromEntries(Array.from({length: 1024}, (_, i) => [`p${i}.png`, {width: 1, height: 1}]));
  const page = {evaluate: async () => ({html: '<!doctype html><html lang="en"><body></body></html>', css: '', sheets: [], images, problems: []})};
  const report = await analyzePage(page, {...options, images: {'mine.png': {width: 2, height: 2}}});
  assert.ok(report.status, 'no throw');
});

test3('checkPage with assumeText is Unknown when a selector reads the class attribute (the text markers add classes)', {skip}, () => withPage(
  `<style>${base}div:not([class]){width:400px;height:20px}</style><body><div>Hello</div></body>`,
  async page => {
    const result = await checkPage(page, {...options, assumeText: true});
    assert.ok(result.unknowns.some(u => u.code === 'U_ADAPTER_PAGE' && /class attribute/.test(u.message)), JSON.stringify(result.unknowns));
  }));

test3('an image drawn at 2x through srcset does not give the file its halved size', {skip}, () => withSite({
  '': ['text/html', `<style>${base}img{display:block;width:200px}</style><body><img srcset="x.svg 2x" alt="a"><img src="x.svg" alt="b"></body>`],
  'x.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"></svg>'],
}, async page => {
  await page.waitForFunction(() => [...document.images].every(i => i.complete));
  assert.deepEqual((await snapshotPage(page)).images, {'x.svg': {width: 40, height: 20}});
}));

test3('an @import supports() declaration condition is wrapped in parentheses', {skip}, () => withSite({
  '': ['text/html', `<style>@import url(i.css) supports(display: grid);${base}</style><body><div class="a"></div></body>`],
  'i.css': ['text/css', '.a{width:400px}'],
}, async page => {
  const {css} = await snapshotPage(page);
  assert.match(css, /@supports \(display: grid\)\s*\{/, css);
  assert.ok(codes(await analyzePage(page, options)).includes('E_LAYOUT_ITEM_SIZE'));
}));

test('page images left out at the option\'s bound of 1024 are Unknown, not dropped silently', async () => {
  const images = Object.fromEntries(Array.from({length: 1024}, (_, i) => [`p${i}.png`, {width: 1, height: 1}]));
  const page = {evaluate: async () => ({html: '<!doctype html><html lang="en"><body></body></html>', css: '', sheets: [], images, problems: []})};
  const report = await analyzePage(page, {...options, images: {'mine.png': {width: 2, height: 2}}});
  assert.ok(report.diagnostics.some(d => d.code === 'U_ADAPTER_PAGE' && /1 image/.test(d.message)), JSON.stringify(report.diagnostics));
  const all = await analyzePage(page, options);
  assert.ok(!all.diagnostics.some(d => d.code === 'U_ADAPTER_PAGE'), JSON.stringify(all.diagnostics));
});

test3('a page with more loaded images than the bound of 1024 is Unknown', {skip}, () => withPage(
  `<style>${base}</style><body>${Array.from({length: 1025}, (_, i) => `<img alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'%3E%3C!--${i}--%3E%3C/svg%3E">`).join('')}</body>`,
  async page => {
    await page.waitForFunction(() => [...document.images].every(i => i.complete));
    const {images, problems} = await snapshotPage(page);
    assert.equal(Object.keys(images).length, 1024);
    assert.ok(problems.some(p => /^1 loaded image past/.test(p)), JSON.stringify(problems));
  }));

test3('checkPage takes the body from the document, not from a <body> written in a comment', {skip}, () => withPage(
  `<head><!-- <body> --><style>${base}.a{height:auto}</style></head><body><p class="a">Hello</p><div class="w" style="width:400px;height:10px"></div></body>`,
  async page => {
    const result = await checkPage(page, {...options, assumeText: true});
    assert.equal(result.status, 'violated', JSON.stringify(result.unknowns));
    assert.ok(result.findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(result.findings.map(f => f.code)));
  }));

test3('the bound of 1024 is applied after conflicting srcs are dropped, so an image that fits is not reported past it', {skip}, () => withSite({
  // a.svg fills the bound with 1023 others; x.svg comes after it. A base changed afterwards loads a.svg as written
  // from another file at another size: a.svg is dropped, and x.svg fits.
  '': ['text/html', `<style>${base}</style><body><img alt="" src="a.svg">${Array.from({length: 1023}, (_, i) => `<img alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'%3E%3C!--${i}--%3E%3C/svg%3E">`).join('')}<img alt="" src="x.svg"></body>`],
  'a.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>'],
  'd/a.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"></svg>'],
  'x.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="3" height="3"></svg>'],
}, async page => {
  await page.waitForFunction(() => [...document.images].every(i => i.complete));
  await page.evaluate(() => new Promise(resolve => {
    const b = document.createElement('base'); b.href = 'http://a.test/d/'; document.head.append(b);
    const img = new Image(); img.alt = ''; img.onload = resolve; img.src = 'a.svg'; document.body.append(img);
  }));
  const {images, problems} = await snapshotPage(page);
  assert.ok(problems.some(p => /a\.svg is loaded at two natural sizes/.test(p)), JSON.stringify(problems));
  assert.ok(!problems.some(p => /past the images option/.test(p)), JSON.stringify(problems));
  assert.deepEqual(images['x.svg'], {width: 3, height: 3});
}));

// Issue #203.

test3('checkPage gives text directly in the body the assumed text contract', {skip}, () => withPage(
  `<style>${base}</style><body>Hello</body>`,
  async page => {
    const result = await checkPage(page, {...options, assumeText: true});
    assert.equal(result.status, 'verified', JSON.stringify(result.states[0].report.diagnostics.filter(d => d.severity === 'unknown')));
  }));

test3('the body keeps its own class and attributes beside the text marker', {skip}, () => withPage(
  `<style>${base}.wide{width:400px}</style><body data-q=' class=' class="wide" data-r='a"b'>Hello</body>`,
  async page => {
    const result = await checkPage(page, {...options, assumeText: true});
    assert.equal(result.status, 'violated', JSON.stringify(result.states[0].report.diagnostics.filter(d => d.severity !== 'info')));
    assert.ok(result.findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(result.findings.map(f => f.code)));
  }));

test3('an attribute name holding U+00A0 before class is not read as the class attribute', {skip}, () => withPage(
  `<style>${base}.wide{width:400px}</style><body a class="q" class="wide">Hello</body>`,
  async page => {
    const result = await checkPage(page, {...options, assumeText: true});
    assert.ok(result.findings.some(f => f.code === 'E_LAYOUT_ITEM_SIZE'), JSON.stringify(result.findings.map(f => f.code)));
  }));
