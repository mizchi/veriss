// Frame summaries (#50): what the frames option claims, read from the frame's document in the browser, and what the
// analysis does with it. A frame left behind (its content collapsed to height 0) still takes the clicks over the host
// links while they show through it: E_A11Y_DEAD_FRAME on the frame. A frame that shows its content with a close button
// is no dead frame and frees the page; one whose close button is display: none leaves the page trapped (E_A11Y_CLICK_TRAP).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const line = {minInlineSize: 40, maxInlineSize: 40, intrinsicBlockSize: 20};
const css = 'html{color:#000;background:#fff}body{margin:0}main{display:block}.l,.m{display:block;width:100px;height:40px;color:#000;font:16px/20px sans-serif}';
const host = '<main><a class="l" href="/a">First</a><a class="m" href="/b">Second</a></main>';
// A fixed slot frame over the top of the page (left behind), and a full-viewport overlay showing a frame (sticky ad).
const slotCSS = '.f{position:fixed;top:0;left:0;width:375px;height:211px;border:0;z-index:100;display:block;background:transparent}';
const overlayCSS = '.ov{position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;background:#000}.f{display:block;position:absolute;top:100px;left:10px;width:300px;height:250px;border:0}';
const slot = '<iframe class="f" title="Advertisement"></iframe>';
const overlay = '<div class="ov"><iframe class="f" title="Advertisement"></iframe></div>';
// The frame's documents: collapsed (close() set its content to height 0), shown with a close button, shown with the
// close button configured off.
const contents = {
  collapsed: '<html><body style="margin:0;background:transparent"><div style="height:0;overflow:hidden;background:#333"><video width="375" height="211"></video></div></body></html>',
  closable: '<html><body style="margin:0;background:#333;height:250px"><button aria-label="Close" style="position:absolute;top:0;right:0;width:44px;height:44px">x</button></body></html>',
  stuck: '<html><body style="margin:0;background:#333;height:250px"><button aria-label="Close" style="display:none">x</button></body></html>',
};

// What a capture step reads of a frame's document (the reference for the frames option).
const summarize = () => {
  // The part of a box left by the ancestors that clip their overflow.
  const seen = el => { let {left, top, right, bottom} = el.getBoundingClientRect();
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) { if (getComputedStyle(a).overflow === 'visible') continue;
      const c = a.getBoundingClientRect(); left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom); }
    return {width: Math.max(0, right - left), height: Math.max(0, bottom - top)}; };
  const painted = el => { const s = getComputedStyle(el), r = seen(el); return r.width > 0 && r.height > 0 && s.visibility === 'visible' && Number(s.opacity) > 0
    && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' || ['IMG', 'VIDEO', 'CANVAS', 'SVG'].includes(el.tagName) || [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())); };
  const shown = el => { const r = seen(el); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility === 'visible'; };
  const controls = [...document.querySelectorAll('a[href], button, [role=button]')].filter(shown);
  const body = document.body;
  // The body's own background spreads to the canvas: it paints only where the body has content to stand on.
  const paintsContent = [...body.querySelectorAll('*')].some(painted) || (painted(body) && body.getBoundingClientRect().height > 0);
  return { paintsContent, contentBlockSize: Math.round(body.getBoundingClientRect().height), controls: controls.length,
    dismiss: controls.some(el => /close|dismiss|×/i.test(el.getAttribute('aria-label') ?? el.textContent)) };
};

const load = async (page, layer, layerCSS, content) => {
  await page.setContent(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><style>${css}${layerCSS}</style></head><body>${host}${layer}</body></html>`);
  // The srcdoc document (marked), not the initial about:blank one: evaluating that one races the navigation.
  await page.evaluate(html => { document.querySelector('.f').srcdoc = html.replace('<html>', '<html data-summary-doc>'); }, contents[content]);
  const frame = page.frames()[1];
  await expect.poll(() => frame.evaluate(() => document.readyState === 'complete' && document.documentElement.hasAttribute('data-summary-doc')).catch(() => false)).toBe(true);
  await frame.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { selector: '.f', ...await frame.evaluate(summarize) };
};
const reportOf = (layer, layerCSS, summary) => analyzeHTML(`<html lang="en"><body>${host}${layer}</body></html>`,
  {name: 'F', css: css + layerCSS, accessibility: true, frames: [summary], boxes: {'.l': line, '.m': line}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], viewport: {min: 400, max: 400, height: {min: 600, max: 600}}});
const codes = (r, code) => r.diagnostics.filter(d => d.code === code);
// The host element a click at the link's center lands on, and whether the link shows there (the same pixels as without the frame).
const probe = async (page, sel) => {
  const box = await page.locator(sel).boundingBox();
  const at = {x: box.x + box.width / 2, y: box.y + box.height / 2};
  const hit = await page.evaluate(({x, y}) => document.elementFromPoint(x, y)?.className, at);
  return {hit, clip: {x: box.x, y: box.y, width: box.width, height: box.height}};
};

test('a frame left behind takes the clicks over links that show through it: E_A11Y_DEAD_FRAME', async ({page}) => {
  await page.setViewportSize({width: 400, height: 600});
  const summary = await load(page, slot, slotCSS, 'collapsed');
  expect(summary).toMatchObject({paintsContent: false, contentBlockSize: 0, controls: 0, dismiss: false});
  for (const sel of ['.l', '.m']) {
    const {hit, clip} = await probe(page, sel);
    expect(hit).toBe('f');
    const withFrame = await page.screenshot({clip});
    await page.evaluate(() => { document.querySelector('.f').style.visibility = 'hidden'; });
    expect(Buffer.compare(withFrame, await page.screenshot({clip}))).toBe(0);
    await page.evaluate(() => { document.querySelector('.f').style.visibility = ''; });
  }
  const dead = codes(reportOf(slot, slotCSS, summary), 'E_A11Y_DEAD_FRAME');
  expect(dead.length).toBeGreaterThan(0);
  expect(dead[0]).toMatchObject({box: '.f', covered: ['.l', '.m']});
});

test('a frame showing its content with a close button is no dead frame and frees the page', async ({page}) => {
  await page.setViewportSize({width: 400, height: 600});
  const summary = await load(page, overlay, overlayCSS, 'closable');
  expect(summary).toMatchObject({paintsContent: true, controls: 1, dismiss: true});
  const r = reportOf(overlay, overlayCSS, summary);
  expect(codes(r, 'E_A11Y_DEAD_FRAME')).toEqual([]);
  expect(codes(r, 'E_A11Y_CLICK_TRAP')).toEqual([]);
  expect(codes(r, 'U_A11Y_CLICK_TRAP')).toEqual([]);
  // The close button in the frame takes the click there.
  const box = await page.locator('.f').boundingBox();
  expect(await page.frames()[1].evaluate(({x, y}) => document.elementFromPoint(x, y)?.tagName, {x: box.width - 22, y: 22})).toBe('BUTTON');
});

test('a frame whose close button is display: none leaves the page trapped: E_A11Y_CLICK_TRAP', async ({page}) => {
  await page.setViewportSize({width: 400, height: 600});
  const summary = await load(page, overlay, overlayCSS, 'stuck');
  expect(summary).toMatchObject({paintsContent: true, controls: 0, dismiss: false});
  for (const sel of ['.l', '.m']) expect((await probe(page, sel)).hit).toBe('ov');
  const r = reportOf(overlay, overlayCSS, summary);
  expect(codes(r, 'U_A11Y_CLICK_TRAP')).toEqual([]);
  const traps = codes(r, 'E_A11Y_CLICK_TRAP');
  expect(traps.length).toBeGreaterThan(0);
  expect(traps[0].message).toMatch(/\.f is a frame whose content has no dismiss control/);
});
