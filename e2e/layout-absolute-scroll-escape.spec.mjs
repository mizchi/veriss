// W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE against the browser: a position: absolute box whose containing block is outside a
// scroll container that holds it does not move when that container scrolls, while its siblings do. Each variant
// scrolls the list and compares how far the box and its row moved; the warning must fire exactly where they differ
// (packages/veriss/test/absolute-scroll-escape.test.mjs).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const rows = Array.from({length: 12}, (_, i) => `<div class="row"><span class="toggle">+</span><span class="caption">dir${i}</span></div>`).join('');
const html = `<main><div class="panel"><h3>Assets</h3><div class="list"><div class="items">${rows}</div></div></div></main>`;
const css = extra => `*{box-sizing:border-box;margin:0}body{margin:0}.panel{position:relative;width:300px;height:400px}h3{height:40px}.list{overflow-y:auto;height:300px}.row{display:flex;height:35px;padding:0 20px}.toggle{position:absolute;left:8px;width:8px;height:20px}.caption{width:100px;height:20px}${extra}`;
// [variant, the warning fires]
const variants = [
  ['', true],
  ['.panel{position:static}', true],
  ['.list{overflow:scroll}', true],
  ['.row{position:relative}', false],
  ['.row{transform:translateX(0)}', false],
  ['.list{position:relative}', false],
  ['.items{position:relative}', false],
];

for (const [extra, warns] of variants) test(`absolute box in a scrolled list (${extra || 'row not positioned'}): warned exactly where it stays put`, async ({page}) => {
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: css(extra), viewport: {min: 320, max: 800, height: {min: 480, max: 900}}});
  const warned = (report.layoutWarnings ?? []).some(w => w.code === 'W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE');
  expect(warned, extra).toBe(warns);
  await page.setViewportSize({width: 400, height: 600});
  await page.setContent(`<!doctype html><html lang="en"><head><style>${css(extra)}</style></head><body>${html}</body></html>`);
  const moved = await page.evaluate(async () => {
    const row = document.querySelectorAll('.row')[3], box = row.querySelector('.toggle');
    const before = [row.getBoundingClientRect().top, box.getBoundingClientRect().top];
    document.querySelector('.list').scrollTop = 70;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return {row: row.getBoundingClientRect().top - before[0], box: box.getBoundingClientRect().top - before[1]};
  });
  expect(moved.row, 'the list scrolled').toBe(-70);
  expect(moved.box !== moved.row, `${extra}: row moved ${moved.row}px, box ${moved.box}px`).toBe(warns);
});

// overflow: hidden is a scroll container only script scrolls: the box escapes it too, but it is not reported (decided:
// the warning is about a list the user scrolls; overflow: hidden is mostly a clip, scrolled programmatically rarely).
test('overflow: hidden scrolled by script also leaves the box behind, and is not warned', async ({page}) => {
  const extra = '.list{overflow:hidden}';
  const report = analyzeHTML(`<html lang="en"><body>${html}</body></html>`, {name: 'P', css: css(extra), viewport: {min: 320, max: 800, height: {min: 480, max: 900}}});
  expect((report.layoutWarnings ?? []).some(w => w.code === 'W_LAYOUT_ABSOLUTE_SCROLL_ESCAPE')).toBe(false);
  await page.setContent(`<!doctype html><html lang="en"><head><style>${css(extra)}</style></head><body>${html}</body></html>`);
  const moved = await page.evaluate(async () => {
    const row = document.querySelectorAll('.row')[3], box = row.querySelector('.toggle');
    const before = [row.getBoundingClientRect().top, box.getBoundingClientRect().top];
    document.querySelector('.list').scrollTop = 70;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return {row: row.getBoundingClientRect().top - before[0], box: box.getBoundingClientRect().top - before[1]};
  });
  expect(moved).toEqual({row: -70, box: 0});
});
