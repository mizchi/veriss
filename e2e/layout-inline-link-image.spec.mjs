// A banner: a block whose only content is a link (or span) around one image, left display: inline. Where the verifier
// decides the line (packages/veriss/test/inline-link-image.test.mjs), the image's box, the link's horizontal extent and
// the block's height agree with the browser. On the baseline with the block font's ascent and descent declared (Roboto
// 16px: 15 and 4): Chromium only; font-size: 0 and vertical-align: top / bottom in all three engines.
// (The link's box is laid out across the line, its hit area; the browser's client rect of an inline box is its font's
// content area, so only its horizontal extent is compared.)
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(new URL('roboto-variable.ttf', fonts)).toString('base64')})}`;
const png = (width, height) => { const p = new PNG({width, height}); p.data.fill(200); return `data:image/png;base64,${PNG.sync.write(p).toString('base64')}`; };
const files = {wide: [300, 250], short: [40, 12], tall: [320, 1200], poster: [640, 360]};
const src = Object.fromEntries(Object.entries(files).map(([k, [w, h]]) => [k, png(w, h)]));
const images = Object.fromEntries(Object.entries(files).map(([k, [width, height]]) => [src[k], {width, height}]));
const link = (file, {tag = 'a', ws = false} = {}) => `${ws ? '\n  ' : ''}<${tag}${tag === 'a' ? ' href="#lp"' : ''}>${ws ? '\n    ' : ''}<img src="${src[file]}" alt="ad">${ws ? '\n  ' : ''}</${tag}>${ws ? '\n' : ''}`;
const bare = file => `<img src="${src[file]}" alt="ad">`;
const roboto = lh => `font-family:Roboto;font-size:16px;line-height:${lh}`;
const cases = [
  // An empty strut: all three engines.
  ...['wide', 'short'].flatMap(file => ['a', 'span'].map(tag => ({slot: 'font-size:0', inner: link(file, {tag})}))),
  {slot: 'font-size:0;text-align:center', inner: link('wide', {ws: true})},
  {slot: 'font-size:0', inner: link('tall'), css: 'img{width:50%;height:auto}'},
  {slot: 'font-size:0;width:160px', inner: link('tall'), css: 'img{max-width:100%;height:auto}'},
  {slot: 'font-size:0;width:160px;height:600px;overflow:hidden', inner: link('tall'), css: 'img{width:100%;height:auto}', clipped: true},
  {slot: 'font-size:0;width:300px;height:170px;overflow:hidden', inner: link('poster'), css: 'img{width:100%;height:100%}', clipped: true},
  // A px line no taller than the image, vertical-align top or bottom: all three.
  {slot: 'font-size:16px;line-height:24px', inner: link('wide'), css: 'img{vertical-align:top}'},
  {slot: 'font-size:16px;line-height:24px', inner: link('wide', {ws: true}), css: 'img{vertical-align:bottom}'},
  // On the baseline with the font's metrics: Chromium.
  ...[10, 16, 20, 30].flatMap(lh => ['wide', 'short'].map(file => ({slot: roboto(`${lh}px`), font: lh, inner: link(file), chromiumOnly: true}))),
  {slot: roboto('1.5'), font: 24, inner: link('wide', {tag: 'span'}), chromiumOnly: true},
  {slot: roboto('20px'), font: 20, inner: link('tall'), css: 'img{width:50%;height:auto}', chromiumOnly: true},
  {slot: `${roboto('20px')};width:160px`, font: 20, inner: link('tall'), css: 'img{width:100%;height:auto}', chromiumOnly: true},
  // The image as the block's own child, its height from its file or a % of the block's: Chromium.
  ...['wide', 'short'].map(file => ({slot: roboto('20px'), font: 20, inner: bare(file), chromiumOnly: true})),
  {slot: roboto('20px'), font: 20, inner: bare('tall'), css: 'img{width:50%;height:auto}', chromiumOnly: true},
  {slot: `${roboto('20px')};width:300px;height:170px;overflow:hidden`, font: 20, inner: bare('poster'), css: 'img{width:100%;height:100%}', chromiumOnly: true, clipped: true},
  {slot: roboto('20px'), font: 20, inner: '<iframe title="ad" src="about:blank" width="300" frameborder="0"></iframe>', css: 'iframe{aspect-ratio:2/1}', chromiumOnly: true},
];

cases.forEach((c, n) => test(`a link around an image alone in its block (${n}): same image box, link extent and block height as the browser`, async ({page, browserName}) => {
  test.skip(c.chromiumOnly && browserName !== 'chromium', 'the font contract gives Chromium\'s rounded metrics');
  test.setTimeout(120_000);
  {
    const css = `body,p{margin:0}.slot{${c.slot}}${c.css ?? ''}`;
    const body = `<main><div class="slot">${c.inner}</div><p class="after">x</p></main>`;
    await page.setViewportSize({width: 400, height: 600});
    await page.setContent(`<!doctype html><html lang="en"><head><style>${face}${css}</style></head><body>${body}</body></html>`);
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); });
    const b = await page.evaluate(() => {
      const r = e => { const x = e.getBoundingClientRect(); return [x.x, x.y, x.width, x.height]; };
      const img = document.querySelector('img, iframe'), wrap = document.querySelector('.slot > a, .slot > span');
      return {img: r(img), wrap: wrap ? r(wrap).slice(0, 3).filter((_, i) => i !== 1) : null, slot: r(document.querySelector('.slot')), after: r(document.querySelector('.after'))[1]};
    });
    const report = analyzeHTML(`<html lang="en"><body>${body}</body></html>`, {name: 'P', css, ua: browserName, images, viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, scrollbars: [{name: 'o', inlineSize: 0, blockSize: 0}],
      boxes: {'.after': {minInlineSize: 10, maxInlineSize: 10, intrinsicBlockSize: 20}, ...(c.font ? {'.slot': {font: {family: 'Roboto', size: 16, lineHeight: c.font, weight: 400, ascent: 15, descent: 4}}} : {})}});
    const label = `${c.slot} ${c.css ?? ''} ${c.inner.replace(/data:[^"]+/g, '…')}`;
    expect(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message), label).toEqual([]);
    const v = x => Number(eval(x.constant)) + 400 * Number(eval(x.coefficient));
    const row = prefix => report.sizes.find(s => s.box.startsWith(prefix));
    const rect = s => s?.rect ? ['inlineStart', 'blockStart', 'inlineSize', 'blockSize'].map(k => v(s.rect[k])) : null;
    const img = row('img') ?? row('iframe'), wrap = row('a@') ?? row('span@'), slot = row('.slot');
    // Under the clipping block a box has its size, not a rect.
    if (c.clipped) expect([v(img.inlineSize), v(img.blockSize)], label).toEqual(b.img.slice(2));
    else expect(rect(img), label).toEqual(b.img);
    if (b.wrap && !c.clipped) expect([rect(wrap)[0], rect(wrap)[2]], label).toEqual(b.wrap);
    expect(v(slot.blockSize), label).toEqual(b.slot[3]);
    if (!c.clipped) expect(rect(row('.after'))[1], label).toEqual(b.after);
  }
}));
