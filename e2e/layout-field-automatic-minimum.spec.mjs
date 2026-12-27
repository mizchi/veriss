// The automatic minimum of a form field (its UA min-width is auto): a row or a column that the analysis passes holds the
// field in Chromium, Firefox and WebKit. Without min-width: 0 every field here overflows some narrow layout (the control).
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.ts';

const fields = {text: '<input class="i" type="text">', number: '<input class="i" type="number">', textarea: '<textarea class="i"></textarea>', range: '<input class="i" type="range">'};
const layouts = ['display:flex', 'display:flex;flex-wrap:wrap', 'display:grid', 'display:grid;grid-template-columns:1fr', 'display:grid;grid-template-columns:auto', 'display:grid;grid-template-columns:minmax(0,1fr)', 'display:flex;flex-direction:column'];
const items = ['', 'width:150px', 'width:100%', 'flex-basis:150px', 'flex:1 1 0px', 'flex:none;width:150px'];
for (const [name, field] of Object.entries(fields)) test(`${name}: a layout that passes holds it`, async ({page, browserName}) => {
  const wrong = []; let passed = 0, overflowed = 0;
  for (const layout of layouts) for (const item of items) for (const min of ['', ';min-width:0']) for (const width of [60, 400]) {
    const css = `*{box-sizing:border-box;margin:0}.w{width:${width}px;${layout}}.i{font:16px/20px Arial;padding:4px;border:1px solid;${item}${min}}`;
    const html = `<html lang="en"><head><style>${css}</style></head><body><div class="w">${field}</div></body></html>`;
    await page.setContent(`<!doctype html>${html}`);
    const drawn = await page.evaluate(() => document.querySelector('.i').getBoundingClientRect().width), over = drawn > width + 0.5;
    if (over && !min) overflowed++;
    const {status} = analyzeHTML(html.replace(/<style>.*<\/style>/, ''), {name: 'P', css, viewport: {min: 1280, max: 1280}});
    if (status === 'verified') passed++;
    if (status === 'verified' && over || status === 'violated' && !over) wrong.push(`${layout} / ${item}${min} / ${width}px: ${status}, ${drawn}px in ${browserName}`);
  }
  expect(wrong).toEqual([]);
  expect(passed).toBeGreaterThan(20);
  expect(overflowed).toBeGreaterThan(0);
});

for (const [name, field] of Object.entries(fields)) test(`${name}: a percentage flex-basis takes the width the row gives it`, async ({page, browserName}) => {
  const wrong = [], decided = {verified: 0, violated: 0};
  for (const flex of ['1', '2 1 30%', '0 0 40%', '1 0 60%', '1 1 100%']) for (const more of ['min-width:0', 'min-width:60px', 'min-width:200px', 'min-width:0;max-width:120px', 'min-width:60px;box-sizing:content-box']) for (const nested of [false, true]) for (const width of [100, 240]) {
    const css = `*{box-sizing:border-box;margin:0}.w{width:${width}px}.r{display:flex}.r .r{flex:1;min-width:0}.l{flex:none;width:46px}.i{font:16px/20px Arial;padding:4px;border:1px solid;flex:${flex};${more}}`;
    const html = `<html lang="en"><head><style>${css}</style></head><body><div class="w"><div class="r"><span class="l"></span>${nested ? `<div class="r">${field}</div>` : field}</div></div></body></html>`;
    await page.setContent(`<!doctype html>${html}`);
    const over = await page.evaluate(() => document.querySelector('.i').getBoundingClientRect().right - document.querySelector('.w').getBoundingClientRect().right);
    const {status} = analyzeHTML(html.replace(/<style>.*<\/style>/, ''), {name: 'P', css, viewport: {min: 1280, max: 1280}});
    if (status !== 'unknown') decided[status]++;
    if (status === 'verified' && over > 0.05 || status === 'violated' && over <= 0.01) wrong.push(`flex:${flex};${more} ${nested ? 'nested' : ''} / ${width}px: ${status}, over by ${over}px in ${browserName}`);
  }
  expect(wrong).toEqual([]);
  expect(decided.verified).toBeGreaterThan(20);
  expect(decided.violated).toBeGreaterThan(10);
});
