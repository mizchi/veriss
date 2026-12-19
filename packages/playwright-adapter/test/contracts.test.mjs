import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import {checkContracts, clickable, contains, noHorizontalScroll, noOverlap} from '../src/index.mjs';

// Hit testing, scroll sizes and client rects are the browser's own: every installed engine runs every case.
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

async function withPage(html, run, viewport = {width: 800, height: 600}) {
  const page = await browser.newPage({viewport});
  try { await page.setContent(`<!doctype html>${html}`); return await run(page); } finally { await page.close(); }
}

// A side panel with a Canvas button, and a fixed toolbar placed by `toolbar` (the case of #229 at 768px).
const editor = toolbar => `<style>
  *{margin:0;box-sizing:border-box} body{font:16px sans-serif}
  .panel{position:absolute;left:500px;top:100px;width:200px;height:300px;padding:10px;background:#eee}
  .panel button{display:block;width:120px;height:40px}
  .toolbar{position:fixed;${toolbar};height:60px;background:#333}
</style><body><div class="panel"><button>Canvas</button></div><div class="toolbar"></div></body>`;
const over = 'left:400px;top:100px;width:300px';   // covers the button (510..630, 110..150) and its centre
const apart = 'left:0;top:500px;width:300px';      // the fix: moved off the panel

test3('a toolbar over the button\'s centre fails clickable and names the toolbar; moved away, it passes', {skip}, async () => {
  await withPage(editor(over), async page => {
    const report = await checkContracts(page, [clickable(page.getByRole('button', {name: 'Canvas', exact: true})), noOverlap('.toolbar', '.panel')]);
    assert.equal(report.status, 'fail');
    const [click, overlap] = report.results;
    assert.equal(click.status, 'fail');
    assert.deepEqual(click.evidence.point, {x: 570, y: 130});
    assert.equal(click.evidence.visible, true);
    assert.equal(click.evidence.enabled, true);
    assert.equal(click.evidence.hit.label, 'div.toolbar');
    assert.equal(click.evidence.hit.insideTarget, false);
    assert.match(click.message, /div\.toolbar/);
    assert.equal(overlap.status, 'fail');
    assert.deepEqual(overlap.evidence.intersection, {left: 500, top: 100, right: 700, bottom: 160, width: 200, height: 60});
    assert.deepEqual(overlap.evidence.a.rect, {left: 400, top: 100, right: 700, bottom: 160, width: 300, height: 60});
    assert.deepEqual(overlap.evidence.b.rect, {left: 500, top: 100, right: 700, bottom: 400, width: 200, height: 300});
  });
  await withPage(editor(apart), async page => {
    const report = await checkContracts(page, [clickable(page.getByRole('button', {name: 'Canvas', exact: true})), noOverlap('.toolbar', '.panel')]);
    assert.equal(report.status, 'pass', JSON.stringify(report.results));
    assert.equal(report.results[0].evidence.hit.isTarget, true);
    assert.equal(report.results[1].evidence.intersection, null);
  });
});

test3('an icon inside the button that receives the hit still counts as the button', {skip}, () => withPage(
  `<style>*{margin:0} button{width:120px;height:40px;padding:0} svg{display:block;margin:auto;width:40px;height:40px}</style>
   <body><button aria-label="Canvas"><svg viewBox="0 0 10 10"><rect class="icon" width="10" height="10"/></svg></button></body>`,
  async page => {
    const report = await checkContracts(page, [clickable('button')]);
    assert.equal(report.status, 'pass', JSON.stringify(report.results));
    const {hit} = report.results[0].evidence;
    assert.equal(hit.isTarget, false);
    assert.equal(hit.insideTarget, true);
    assert.match(hit.label, /^(svg|rect)/);
  }));

test3('a Locator reaches a button inside an open shadow root, and the hit is followed into it', {skip}, () => withPage(
  `<style>*{margin:0}</style><body><div id="host"></div>
   <script>document.getElementById('host').attachShadow({mode: 'open'}).innerHTML = '<button style="width:100px;height:30px">Inside</button>'</script></body>`,
  async page => {
    const report = await checkContracts(page, [clickable(page.getByRole('button', {name: 'Inside'})), clickable('button')]);
    assert.equal(report.results[0].status, 'pass', JSON.stringify(report.results[0]));
    assert.equal(report.results[0].evidence.hit.isTarget, true);
    // A selector string is matched in the document only, as querySelectorAll does.
    assert.deepEqual(report.results[1].problems, [{target: 'target', code: 'missing', matches: 0}]);
  }));

test3('a Locator into an iframe is Unknown (its rects and hit testing are of another document)', {skip}, () => withPage(
  `<style>*{margin:0}</style><body><iframe srcdoc="<button>In frame</button>"></iframe></body>`,
  async page => {
    await page.frameLocator('iframe').getByRole('button').waitFor();
    const [result] = (await checkContracts(page, [clickable(page.frameLocator('iframe').getByRole('button'))])).results;
    assert.equal(result.status, 'unknown');
    assert.deepEqual(result.problems, [{target: 'target', code: 'other-frame'}]);
  }));

test3('a front element with pointer-events: none overlaps (noOverlap fails) but leaves the button clickable', {skip}, async () => {
  await withPage(editor(`${over};pointer-events:none`), async page => {
    const report = await checkContracts(page, [noOverlap('.toolbar', '.panel button'), clickable('.panel button')]);
    assert.equal(report.results[0].status, 'fail');
    assert.equal(report.results[1].status, 'pass', JSON.stringify(report.results[1]));
    assert.equal(report.results[1].evidence.hit.isTarget, true);
    assert.equal(report.status, 'fail');
  });
});

// #232: 600px child, 20px padding on the body and on its parent each side. At 679px the page does not scroll, but the
// child is 1px wider than the parent's content box; at 680px it fits.
const editorHost = `<style>*{box-sizing:border-box} html,body{margin:0} body{padding:0 20px} .host{padding:20px} #editor{width:600px;height:10px}</style>
  <body><div class="host"><div id="editor"></div></div></body>`;
test3('#232 at 679px: the page does not scroll, and contains reports the 1px past the parent\'s content box', {skip}, async () => {
  await withPage(editorHost, async page => {
    const report = await checkContracts(page, [noHorizontalScroll('html'), contains('.host', '#editor')]);
    const [scroll, inside] = report.results;
    assert.equal(scroll.status, 'pass', JSON.stringify(scroll));
    assert.equal(scroll.evidence.scope, 'page');
    assert.equal(scroll.evidence.overflow, 0);
    assert.equal(inside.status, 'fail');
    assert.deepEqual(inside.evidence.overflow, {top: 0, right: 1, bottom: 0, left: 0});
    assert.deepEqual(inside.evidence.edges, ['right']);
    assert.deepEqual(inside.evidence.parent.contentBox, {left: 40, top: 20, right: 639, bottom: 30, width: 599, height: 10});
    assert.match(inside.message, /1px on the right/);
  }, {width: 679, height: 400});
  await withPage(editorHost, async page => {
    const report = await checkContracts(page, [noHorizontalScroll('html'), contains('.host', '#editor')]);
    assert.equal(report.status, 'pass', JSON.stringify(report.results));
    assert.deepEqual(report.results[1].evidence.overflow, {top: 0, right: 0, bottom: 0, left: 0});
  }, {width: 680, height: 400});
  await withPage(editorHost, async page => {
    const [scroll, inside] = (await checkContracts(page, [noHorizontalScroll('html'), contains('.host', '#editor')])).results;
    assert.equal(scroll.status, 'fail');
    assert.equal(scroll.evidence.overflow, 265);
    assert.equal(inside.evidence.overflow.right, 305);
  }, {width: 375, height: 400});
});

test3('the page is told apart from a child that scrolls on purpose', {skip}, async () => {
  const html = wide => `<style>html,body{margin:0} pre{overflow-x:auto;width:200px} .wide{width:${wide}px;height:10px}</style>
    <body><pre><span style="display:inline-block;width:900px">code</span></pre><div class="wide"></div></body>`;
  await withPage(html(300), async page => {
    const [pageScroll, pre] = (await checkContracts(page, [noHorizontalScroll('html'), noHorizontalScroll('pre')])).results;
    assert.equal(pageScroll.status, 'pass', JSON.stringify(pageScroll));
    assert.deepEqual(pageScroll.evidence.scrollableChildren.map(c => c.label), ['pre']);
    assert.equal(pre.status, 'fail');
    assert.equal(pre.evidence.scope, 'element');
    assert.equal(pre.evidence.overflowX, 'auto');
    assert.equal(pre.evidence.overflow, pre.evidence.scrollWidth - pre.evidence.clientWidth);
    assert.ok(pre.evidence.overflow >= 700, JSON.stringify(pre.evidence));
  });
  await withPage(html(1000), async page => {
    const [pageScroll] = (await checkContracts(page, [noHorizontalScroll('html')])).results;
    assert.equal(pageScroll.status, 'fail');
    assert.equal(pageScroll.evidence.overflow, 200);
  });
});

test3('a target that matches nothing, or several elements, is reported per contract and never passes', {skip}, () => withPage(
  `<style>*{margin:0}</style><body><p class="item">a</p><p class="item">b</p><button>Go</button></body>`,
  async page => {
    const report = await checkContracts(page, [
      clickable('.missing'), clickable('.item'), clickable(page.getByRole('button', {name: 'Stop'})),
      clickable(page.locator('p')), contains('body', 'button'), clickable('[['),
    ]);
    const problems = report.results.map(r => [r.status, r.problems?.map(p => `${p.target}:${p.code}:${p.matches ?? ''}`)]);
    assert.deepEqual(problems, [
      ['unknown', ['target:missing:0']],
      ['unknown', ['target:ambiguous:2']],
      ['unknown', ['target:missing:0']],
      ['unknown', ['target:ambiguous:2']],
      ['pass', undefined],
      ['unknown', ['target:invalid-selector:']],
    ]);
    assert.equal(report.status, 'unknown');
    assert.match(report.results[2].targets.target, /getByRole/);
  }));

test3('checking clicks nothing, scrolls nothing and moves no focus', {skip}, () => withPage(
  `<style>*{margin:0} .spacer{height:2000px} button{width:100px;height:30px}</style>
   <body><input id="field"><div class="spacer"></div><button>Far</button>
   <script>window.events = 0; for (const t of ['click','pointerdown','pointerup','mousedown','mouseup','mouseover','focus','scroll']) addEventListener(t, () => window.events++, true);</script></body>`,
  async page => {
    // WebKit scrolls a focused field back into view: focus it without scrolling, after the scroll.
    await page.evaluate(() => { window.scrollTo(0, 100); document.getElementById('field').focus({preventScroll: true}); });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await page.evaluate(() => window.scrollY), 100);
    await page.evaluate(() => { window.events = 0; });
    const report = await checkContracts(page, [clickable('button'), clickable('#field')]);
    const [far, field] = report.results;
    assert.equal(far.status, 'fail');
    assert.equal(far.evidence.inViewport, false);
    assert.equal(far.evidence.hit, null);
    assert.equal(field.status, 'fail', 'scrolled 100px down, the field is above the viewport');
    assert.deepEqual(report.observedAt.scroll, {x: 0, y: 100});
    assert.deepEqual(await page.evaluate(() => [window.scrollY, window.events, document.activeElement.id]), [100, 0, 'field']);
  }));

test3('a disabled button, or one with no box, is not clickable', {skip}, () => withPage(
  `<style>*{margin:0} button{width:100px;height:30px} .gone{display:none}</style><body><button disabled>Off</button><button class="gone">Gone</button></body>`,
  async page => {
    const [off, gone] = (await checkContracts(page, [clickable('button[disabled]'), clickable('.gone')])).results;
    assert.equal(off.status, 'fail');
    assert.equal(off.evidence.enabled, false);
    assert.equal(gone.status, 'fail');
    assert.equal(gone.evidence.visible, false);
  }));

test3('a rotated box is Unknown for the rectangle checks (its client rect is larger than the box)', {skip}, () => withPage(
  `<style>*{margin:0} div{position:absolute;width:100px;height:100px} .a{left:0;top:0;transform:rotate(45deg)} .b{left:110px;top:0}</style><body><div class="a"></div><div class="b"></div></body>`,
  async page => {
    const [overlap] = (await checkContracts(page, [noOverlap('.a', '.b')])).results;
    assert.equal(overlap.status, 'unknown');
    assert.deepEqual(overlap.problems.map(p => `${p.target}:${p.code}`), ['a:transformed']);
  }));

test3('the report is a browser observation at the current viewport, not a static verification', {skip}, () => withPage(
  `<style>*{margin:0}</style><body><button>Go</button></body>`,
  async page => {
    const report = await checkContracts(page, [clickable('button')]);
    assert.equal(report.basis, 'browser-observation');
    assert.equal(report.status, 'pass');
    assert.deepEqual(report.observedAt.viewport, {width: 800, height: 600});
    assert.ok(report.results.every(r => r.basis === 'browser-observation'));
    assert.doesNotMatch(JSON.stringify(report), /verified/);
  }));
