import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import {analyzeLocator} from '../src/index.mjs';

// The same harness as page.test.mjs: every installed engine runs every case.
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
const options = {name: 'P', viewport: {min: 375, max: 375}};
const itemSize = report => report.diagnostics.find(d => d.code === 'E_LAYOUT_ITEM_SIZE');

// #230: an editor frame inside a page whose body and frame have 20px of padding on each side; its child is 600px wide.
const frame = (css, before = '') => `<style>*{box-sizing:border-box}body{margin:0;padding:0 20px}.host{padding:0 20px}${css}</style><body>${before}<div class="host"><div id="editor"></div></div></body>`;

test3('a frame chosen by a locator keeps the width its ancestors give it', {skip}, () => withPage(frame('#editor{width:600px}'), async page => {
  const report = await analyzeLocator(page.locator('.host'), options);
  assert.equal(report.status, 'violated', JSON.stringify(report.diagnostics));
  assert.match(itemSize(report).message, /requires 600px but receives 295px/);
}));

test3('a frame that fits is verified (the control)', {skip}, () => withPage(frame('#editor{max-width:600px}'), async page => {
  const report = await analyzeLocator(page.locator('.host'), options);
  assert.equal(report.status, 'verified', JSON.stringify(report.diagnostics));
}));

test3('a heading outside the frame, which leaves the whole page Unknown, does not hide the frame\'s violation', {skip}, () => withPage(frame('#editor{width:600px}h1{margin:1em 0}', '<h1>Title</h1>'), async page => {
  const report = await analyzeLocator(page.locator('.host'), options);
  assert.match(itemSize(report)?.message ?? JSON.stringify(report.diagnostics), /requires 600px but receives 295px/);
  assert.ok(!report.diagnostics.some(d => d.code === 'U_LAYOUT_CSS'), JSON.stringify(report.diagnostics));
}));

test3('a width given by a CSS variable on an ancestor is inherited', {skip}, () => withPage(frame('body{--w:600px}#editor{width:var(--w)}', '<h1>Title</h1>'), async page => {
  const report = await analyzeLocator(page.locator('.host'), options);
  assert.match(itemSize(report)?.message ?? JSON.stringify(report.diagnostics), /requires 600px but receives 295px/);
}));

// In a flex row the other items decide the width an item gets: they stay.
test3('the other items of a flex row an ancestor is in are kept', {skip}, () => withPage(
  '<style>*{box-sizing:border-box}body{margin:0}.row{display:flex}.side{flex:none;width:200px}.main{flex:1 1 0;min-width:0}#editor{width:250px}</style><body><div class="row"><div class="side"></div><div class="main"><div id="editor"></div></div></div></body>',
  async page => {
    const report = await analyzeLocator(page.locator('.main'), options);
    assert.match(itemSize(report)?.message ?? JSON.stringify(report.diagnostics), /requires 250px but receives 175px/);
  }));

// A sibling combinator that matched in the page and no longer matches once the sibling is left out is Unknown.
test3('a selector that relies on a sibling left out is Unknown', {skip}, () => withPage(frame('h1 + .host #editor{width:600px}', '<h1 style="margin:0">Title</h1>'), async page => {
  const report = await analyzeLocator(page.locator('.host'), options);
  assert.notEqual(report.status, 'verified');
  assert.ok(report.diagnostics.some(d => d.code === 'U_ADAPTER_PAGE' && /h1 \+ \.host/.test(d.message)), JSON.stringify(report.diagnostics));
}));

test3('a locator matching no element or several elements is rejected, naming the count', {skip}, () => withPage(frame('', '<div class="host"></div>'), async page => {
  await assert.rejects(analyzeLocator(page.locator('.missing'), options), /0 elements/);
  await assert.rejects(analyzeLocator(page.locator('.host'), options), /2 elements/);
}));

test3('the page is left as it was: its DOM and its form values', {skip}, () => withPage(
  '<style>body{margin:0}</style><body><h1>T</h1><div class="host"><input id="i" value="a"><select id="s"><option>x</option><option>y</option></select></div><p>after</p></body>',
  async page => {
    await page.fill('#i', 'typed');
    await page.selectOption('#s', 'y');
    const state = () => page.evaluate(() => [document.documentElement.outerHTML, document.getElementById('i').value, document.getElementById('s').value]);
    const before = await state();
    await analyzeLocator(page.locator('.host'), options);
    assert.deepEqual(await state(), before);
  }));

test3('an element in a shadow tree is rejected', {skip}, () => withPage(
  '<body><div id="h"></div><script>document.getElementById("h").attachShadow({mode:"open"}).innerHTML="<p class=in>x</p>"</script></body>',
  async page => { await assert.rejects(analyzeLocator(page.locator('.in'), options), /shadow tree/); }));
