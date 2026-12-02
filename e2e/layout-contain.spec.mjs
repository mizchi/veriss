// contain: layout / paint (CSS Containment 2 §3.2, §3.3) as the verifier models them
// (packages/veriss/test/contain.test.mjs): the containing block of absolute and fixed descendants, an independent
// formatting context (a child's margin stays inside), a stacking context, and for paint a clip at the padding box.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const g = 'display:grid;grid-template-columns:minmax(0,1fr)';
const base = `*{box-sizing:border-box;margin:0}html,body,.page{${g}}`;
const doc = (css, html) => `<!doctype html><html lang="en"><head><style>${base}${css}</style></head><body>${html}</body></html>`;
const verify = (css, html, options = {}) => analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: base + css, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}], ...options});
const n = t => { const [a, b = '1'] = String(t ?? '0').split('/'); return Number(a) / Number(b); };
const rectOf = (r, box) => { const s = r.sizes.find(s => s.box === box); const v = x => n(x.constant) + 400 * n(x.coefficient) + 600 * n(x.heightCoefficient); return [s.rect ? v(s.rect.inlineStart) : null, s.rect ? v(s.rect.blockStart) : null, v(s.inlineSize), v(s.blockSize)]; };
const browserRect = (page, sel) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }, sel);

const nested = '<main class="page"><div class="top"></div><div class="a"><div class="o"></div></div></main>';
const nestedCSS = extra => `.top{height:50px}.a{height:100px;margin-left:30px}.o{position:absolute;top:10px;left:10px;right:10px;height:20px}${extra}`;

test.beforeEach(async ({page}) => { await page.setViewportSize({width: 400, height: 600}); });

for (const contain of ['layout', 'paint', 'content']) test(`contain: ${contain} is the containing block of an absolute and a fixed descendant`, async ({page}) => {
  await page.setContent(doc(nestedCSS(`.a{contain:${contain}}`), nested));
  const abs = await browserRect(page, '.o');
  expect(abs).toEqual([40, 60, 350, 20]);
  const r = verify(nestedCSS(`.a{contain:${contain}}`), nested);
  expect(r.status).toBe('verified');
  const mine = rectOf(r, '.o');
  expect(mine[2]).toBe(abs[2]);
  if (contain === 'layout') expect(mine).toEqual(abs);
  // A fixed descendant is placed against .a too (and scrolls with it): the verifier says so (W_LAYOUT_FIXED_TRAPPED).
  await page.setContent(doc(nestedCSS(`.a{contain:${contain}}.o{position:fixed}`), nested));
  expect(await browserRect(page, '.o')).toEqual([40, 60, 350, 20]);
  const fixed = verify(nestedCSS(`.a{contain:${contain}}.o{position:fixed}`), nested);
  expect((fixed.layoutWarnings ?? []).some(w => w.code === 'W_LAYOUT_FIXED_TRAPPED' && /contain: /.test(w.message))).toBe(true);
});

test('contain: style is none of these: the absolute box takes the initial containing block', async ({page}) => {
  await page.setContent(doc(nestedCSS('.a{contain:style}'), nested));
  expect((await browserRect(page, '.o'))[2]).toBe(380);
  expect(rectOf(verify(nestedCSS('.a{contain:style}'), nested), '.o')[2]).toBe(380);
});

for (const contain of ['layout', 'paint']) test(`contain: ${contain} keeps a child's top margin inside (no collapsing through)`, async ({page}) => {
  const html = '<main class="page"><div class="a"><div class="c"></div></div></main>';
  const css = extra => `.page{display:block}.a{display:block}.c{display:block;height:20px;margin-top:16px}${extra}`;
  await page.setContent(doc(css(''), html));
  expect(await browserRect(page, '.a')).toEqual([0, 16, 400, 20]);
  expect(rectOf(verify(css(''), html), '.a')).toEqual([0, 16, 400, 20]);
  await page.setContent(doc(css(`.a{contain:${contain}}`), html));
  const a = await browserRect(page, '.a');
  expect(a).toEqual([0, 0, 400, 36]);
  expect(rectOf(verify(css(`.a{contain:${contain}}`), html), '.a')).toEqual(a);
});

test('contain: paint clips at the padding box (a point past it hits what is below); layout does not', async ({page}) => {
  const html = '<main class="page"><div class="a"><div class="c"></div></div></main>';
  const css = extra => `.a{height:40px;padding:5px}.c{height:100px;background:#c00}${extra}`;
  await page.setContent(doc(css('.a{contain:paint}'), html));
  expect(await page.evaluate(() => document.elementFromPoint(10, 60)?.className)).not.toBe('c');
  expect(await page.evaluate(() => document.elementFromPoint(10, 30)?.className)).toBe('c');
  await page.setContent(doc(css('.a{contain:layout}'), html));
  expect(await page.evaluate(() => document.elementFromPoint(10, 60)?.className)).toBe('c');
  // The verifier reads contain: paint as overflow: clip (the same report), and contain: layout as visible.
  const codes = css => verify(css, html, {integrity: true}).diagnostics.map(d => d.code).sort();
  expect(codes(css('.a{contain:paint}'))).toEqual(codes(css('.a{overflow:clip}')));
});

for (const contain of ['layout', 'paint']) test(`contain: ${contain} makes a stacking context: a z-index inside does not escape`, async ({page}) => {
  const html = '<main class="page"><div class="card"><div class="layer"><a class="t" href="/x" aria-label="Go"></a></div><div class="top"></div></div></main>';
  const css = extra => `.page{background:#fff;color:#000}.card{position:relative;height:60px}.layer{position:absolute;inset:0}.t{position:relative;z-index:5;display:block;width:60px;height:30px}.top{position:absolute;z-index:1;inset:0;background:#fff}${extra}`;
  await page.setContent(doc(css(''), html));
  expect(await page.evaluate(() => document.elementFromPoint(10, 10)?.className)).toBe('t');
  await page.setContent(doc(css(`.layer{contain:${contain}}`), html));
  expect(await page.evaluate(() => document.elementFromPoint(10, 10)?.className)).toBe('top');
  expect(verify(css(`.layer{contain:${contain}}`), html, {accessibility: true}).diagnostics.filter(d => d.code === 'E_A11Y_OCCLUDED').map(d => d.box)).toEqual(['.t']);
});
