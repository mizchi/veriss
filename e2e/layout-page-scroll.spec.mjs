// Checklist E1: a state change that makes the page overflow the viewport shows the page scrollbar, which narrows the
// page (where scrollbars are classic): the verifier's pageScroll says which states fit and which overflow, as the
// browser scrolls, and W_LAYOUT_SCROLLBAR_SHIFT holds exactly where html's inline size changes between the states.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';
import {analyzeStates} from '../packages/adapter-core/src/index.mjs';

const css = '*{margin:0}.short{height:100px}.long{height:900px}';
const viewport = {min: 400, max: 400, height: {min: 600, max: 600}};
const states = [{html: '<div class="short"></div>', choices: {open: false}}, {html: '<div class="long"></div>', choices: {open: true}}];
const variants = ['', 'html{scrollbar-gutter:stable}', 'html{overflow-y:scroll}', 'html{overflow:hidden}'];

test('pageScroll and W_LAYOUT_SCROLLBAR_SHIFT agree with the browser\'s page width across the states', async ({playwright}) => {
  // Headless Chromium hides scrollbars by default; without --hide-scrollbars and overlay scrollbars it draws classic ones.
  const browser = await playwright.chromium.launch({ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--disable-features=OverlayScrollbar,OverlayScrollbars,FluentOverlayScrollbar']});
  const page = await browser.newPage({viewport: {width: 400, height: 600}});
  for (const extra of variants) {
    const widths = [], scrolls = [];
    for (const state of states) {
      await page.setContent(`<!doctype html><html lang="en"><head><style>${css}${extra}</style></head><body>${state.html}</body></html>`);
      const b = await page.evaluate(() => ({width: document.body.getBoundingClientRect().width, scrolls: document.documentElement.scrollHeight > innerHeight}));
      widths.push(b.width); scrolls.push(b.scrolls);
      const r = analyzeHTML(`<html lang="en"><body>${state.html}</body></html>`, {name: 'P', css: css + extra, viewport, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
      // (html's clientWidth leaves the stable gutter in until the scrollbar shows: the body's box is what moves.)
      if (!extra.includes('hidden')) expect(r.pageScroll?.overflows, `${extra} ${state.html}`).toBe(b.scrolls);
    }
    const shift = analyzeStates({states, css: css + extra}, {viewport, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]}).findings.some(f => f.code === 'W_LAYOUT_SCROLLBAR_SHIFT');
    expect(shift, `${extra}: widths ${widths}`).toBe(widths[0] !== widths[1]);
  }
  await browser.close();
});

// html, body { height: 100% } with a page longer than the viewport: body's box keeps the viewport's height and its
// content passes it, and the viewport scrolls to the end of it (body's overflow goes to the viewport), in all three
// browsers. The verifier reports the page scroll (pageScroll.overflows), not body's content spilling out of its box.
// Under html { overflow: hidden } the rest cannot be scrolled to by the user, and the error stays.
test('html, body { height: 100% } with a longer page scrolls the viewport to the end of body\'s content', async ({page}) => {
  const html = '<html lang="en"><body><div class="w"><div class="long"></div></div></body></html>';
  for (const extra of ['html,body{height:100%}', 'html{height:100%}', 'html{height:100%}body{height:600px}', 'html,body{height:100%}body{background:#eee}',
    'html,body{height:100%}body{display:flex;flex-direction:column}', 'html,body{height:100%}html{overflow:hidden}']) {
    const css = `*{margin:0}${extra}.long{height:900px}`;
    await page.setViewportSize({width: 400, height: 600});
    await page.setContent(`<!doctype html>${html.replace('<body>', `<head><style>${css}</style></head><body>`)}`);
    const b = await page.evaluate(() => ({root: document.documentElement.getBoundingClientRect().height, end: document.querySelector('.long').getBoundingClientRect().bottom,
      scrollHeight: document.documentElement.scrollHeight, userScrolls: getComputedStyle(document.documentElement).overflowY !== 'hidden'}));
    expect(b.root, extra).toBeLessThan(b.end); // the content passes html's box (and body's)
    expect(b.scrollHeight, extra).toBeGreaterThanOrEqual(b.end); // and the viewport scrolls to its end
    const r = analyzeHTML(html, {name: 'P', css, viewport, integrity: true, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
    const errors = r.diagnostics.filter(d => d.severity === 'error').map(d => `${d.code} ${d.box}`);
    if (b.userScrolls) expect(r.pageScroll?.overflows, extra).toBe(b.scrollHeight > 600); // (hidden shows no scrollbar)
    expect(errors.length === 0, `${extra}: ${errors}`).toBe(b.userScrolls);
  }
});
