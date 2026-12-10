// An image alone on its line in a box of definite height, on the baseline: the line keeps the strut's descent under
// the image, so a box as tall as the image is a few px short of its line (packages/veriss/test/strut-overflow.test.mjs).
// The static verdict is an E_LAYOUT_TRACKS of the box; the browser decides whether that descent harms anything:
//   - ink: with the box's overflow shown, does anything paint in the strip under the box (a background, shadow or
//     outline on the link)? Where the box hides it, that is cut off; where it shows it, it spills out;
//   - scrolling: does the descent make the box itself, a scroller around it or the page scroll where they would not
//     without it (the image display: block, no strut), or grow a range that exists anyway by more than 24px?
// They must agree in Chromium, Firefox and WebKit. (The verdict is the Chromium model's, with Roboto's metrics; the
// other engines' descent differs by a px or two, which changes no case here.)
import {test, expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const fonts = new URL('../packages/veriss/text-metrics/fixtures/', import.meta.url);
const face = `@font-face{font-family:"Roboto";src:url(data:font/ttf;base64,${readFileSync(new URL('roboto-variable.ttf', fonts)).toString('base64')})}`;
const png = (() => { const p = new PNG({width: 300, height: 250}); for (let i = 0; i < p.data.length; i += 4) { p.data[i] = 30; p.data[i + 1] = 90; p.data[i + 2] = 30; p.data[i + 3] = 255; } return `data:image/png;base64,${PNG.sync.write(p).toString('base64')}`; })();
const linked = `<a href="#lp"><img src="${png}" alt="ad"></a>`, bare = `<img src="${png}" alt="ad">`;
const slotCSS = 'html,body{margin:0;background:#fff}.slot{font-family:Roboto;font-size:16px;line-height:20px;width:300px;height:250px;margin-left:40px}img{width:300px;height:250px}.after{height:20px}';
const page = (inner, {before = '', after = '<div class="after"></div>'} = {}) => `${before}<div class="slot">${inner}</div>${after}`;
const scroller = (inner, rest = '') => page(inner, {before: '<div class="scroller">', after: `${rest}</div><div class="after"></div>`});
const cases = [
  {name: 'hidden, an image in a link', html: page(linked), css: '.slot{overflow:hidden}'},
  {name: 'clip, an image', html: page(bare), css: '.slot{overflow:clip}'},
  {name: 'visible with content after it', html: page(linked), css: ''},
  {name: 'visible in a scroller it fits', html: scroller(linked), css: '.scroller{height:250px;overflow-y:auto}'},
  {name: 'visible in a scroller with content after it', html: scroller(linked, '<div class="after"></div>'), css: '.scroller{height:250px;overflow-y:auto}'},
  {name: 'visible in a scroller with padding under it', html: scroller(linked), css: '.scroller{height:250px;padding-bottom:10px;overflow-y:auto}'},
  {name: 'visible in an overflow: hidden box', html: scroller(linked), css: '.scroller{height:250px;overflow-y:hidden}'},
  {name: 'visible at the bottom of a page that fits the viewport', html: page(linked, {before: '<div class="pad"></div>', after: ''}), css: '.pad{height:350px}'},
  {name: 'visible at the bottom of a taller viewport', html: page(linked, {before: '<div class="pad"></div>', after: ''}), css: '.pad{height:300px}'},
  {name: 'auto, an image in a link', html: page(linked), css: '.slot{overflow-y:auto}'},
  {name: 'scroll, an image', html: page(bare), css: '.slot{overflow:scroll}'},
  {name: 'hidden, an underlined link', html: page(linked), css: '.slot{overflow:hidden}a{text-decoration:underline 6px red}'},
  {name: 'hidden, the box underlined', html: page(bare), css: '.slot{overflow:hidden;text-decoration:underline 6px red}'},
  {name: 'hidden, a link with a background', html: page(linked), css: '.slot{overflow:hidden}a{background:red}'},
  {name: 'visible, a link with a background', html: page(linked), css: 'a{background:red}'},
  {name: 'hidden, a link with a box-shadow', html: page(linked), css: '.slot{overflow:hidden}a{box-shadow:0 0 0 2px red}'},
  {name: 'hidden, a link with an outline', html: page(linked), css: '.slot{overflow:hidden}a{outline:2px solid red}'},
];

// What the browser shows the descent doing: ink under the box (its overflow shown), and the scroll ranges it adds.
const harm = async (page, css, html) => {
  const load = async extra => {
    await page.setContent(`<!doctype html><html lang="en"><head><style>${face}${slotCSS}${css}${extra}</style></head><body>${html}</body></html>`);
    await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode())); });
  };
  await load('.slot{overflow:visible!important}');
  const box = await page.evaluate(() => { const r = document.querySelector('.slot').getBoundingClientRect(); return {x: r.x, bottom: r.bottom}; });
  const shot = PNG.sync.read(await page.screenshot({fullPage: true, clip: {x: box.x - 30, y: Math.ceil(box.bottom), width: 360, height: 30}}));
  let ink = 0;
  for (let i = 0; i < shot.data.length; i += 4) if (shot.data[i] < 245 || shot.data[i + 1] < 245 || shot.data[i + 2] < 245) ink++;
  const extents = () => page.evaluate(() => {
    const slot = document.querySelector('.slot'), list = [];
    for (let a = slot; a && a !== document.body; a = a.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(a).overflowY)) list.push(a);
    return [...list, document.scrollingElement].map(e => [e.scrollHeight, e.clientHeight]);
  });
  await load('');
  const shown = await extents();
  await load('img{display:block}');
  const without = await extents();
  const scrolls = shown.filter(([s, c], i) => s > c && s > without[i][0] && (without[i][0] <= c || s - Math.max(without[i][0], c) > 24));
  return {ink, scrolls: scrolls.length};
};

for (const c of cases) test(`strut overflow: ${c.name}`, async ({page}) => {
  await page.setViewportSize({width: 400, height: 600});
  const report = analyzeHTML(`<html lang="en"><body>${c.html.replace(/data:[^"]+/g, 'ad.png')}</body></html>`, {name: 'P', css: slotCSS + c.css, scrollIntent: 'css',
    viewport: {min: 400, max: 400, height: {min: 600, max: 600}}, images: {'ad.png': {width: 300, height: 250}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}],
    boxes: {'.slot': {font: {family: 'Roboto', size: 16, lineHeight: 20, weight: 400, ascent: 15, descent: 4}}}});
  expect(report.diagnostics.filter(d => d.severity === 'unknown').map(d => d.message)).toEqual([]);
  const flagged = report.diagnostics.some(d => d.severity === 'error' && d.box === '.slot' && d.code === 'E_LAYOUT_TRACKS');
  const seen = await harm(page, c.css, c.html);
  expect(flagged, `${c.name}: ${JSON.stringify(seen)}`).toBe(seen.ink > 0 || seen.scrolls > 0);
  // Every case shows the gap warning.
  expect((report.layoutWarnings ?? []).some(w => w.code === 'W_LAYOUT_IMAGE_BASELINE_GAP')).toBe(true);
});
