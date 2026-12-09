// A definite-size scroll container (overflow auto / scroll) whose content is larger than it: by default (scrollIntent:
// 'css') the static check takes the CSS as the scroll intent and reports no E_LAYOUT_TRACKS on the scrolling axis. Here
// the browser confirms that is sound: scrolled to its end, the container shows its last child (elementFromPoint at the
// child's centre hits it). overflow: hidden, which the check still reports, is compared too: it cannot be scrolled by
// the user (scrolling it from script is not a user action; wheel input does nothing), so its last child stays out of
// view at scroll position 0. Run in Chromium, Firefox and WebKit.
import {test, expect} from '@playwright/test';
import {analyzeHTML} from '../packages/veriss/src/html.mjs';

const base = '*{margin:0;padding:0;box-sizing:border-box}html,body{display:grid;grid-template-columns:minmax(0,1fr)}.i{height:200px;background:#ccc}.w{flex:0 0 200px;height:20px;background:#ccc}';
const column = '<div class="s"><div class="i"></div><div class="i"></div><div class="i last"></div></div>';
const row = '<div class="s"><div class="w"></div><div class="w"></div><div class="w last"></div></div>';
const cases = [
  {css: '.s{display:block;height:300px;overflow-y:auto}', html: column, axis: 'block', scrolls: true},
  {css: '.s{display:block;height:300px;overflow:scroll}', html: column, axis: 'block', scrolls: true},
  {css: '.s{display:grid;grid-template-columns:minmax(0,1fr);height:300px;overflow-y:auto}', html: column, axis: 'block', scrolls: true},
  {css: '.s{display:flex;flex-direction:column;height:300px;overflow-y:auto}.i{flex-shrink:0}', html: column, axis: 'block', scrolls: true},
  // overflow-y: auto alone makes overflow-x auto: the row scrolls sideways.
  {css: '.s{display:flex;width:300px;height:100px;overflow-y:auto}', html: row, axis: 'inline', scrolls: true},
  {css: '.s{display:block;height:300px;overflow:hidden}', html: column, axis: 'block', scrolls: false},
];

for (const c of cases) test(`${c.css}: ${c.scrolls ? 'scrolls to its last child' : 'cuts its last child off'}`, async ({page}) => {
  const report = analyzeHTML(`<html lang="en"><body>${c.html}</body></html>`, {name: 'P', css: base + c.css, viewport: {min: 360, max: 800, height: {min: 400, max: 800}}, scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]});
  const tracks = report.diagnostics.filter(d => d.code === 'E_LAYOUT_TRACKS' && d.box === '.s' && d.axis === c.axis);
  expect(tracks.length > 0, 'static E_LAYOUT_TRACKS').toBe(!c.scrolls);
  await page.setViewportSize({width: 600, height: 600});
  await page.setContent(`<!doctype html><html lang="en"><head><style>${base}${c.css}</style></head><body>${c.html}</body></html>`);
  const s = page.locator('.s');
  await s.hover();
  // A user scroll: wheel steps over the container until it reaches its end (Firefox moves a bounded step per event).
  const atEnd = () => page.evaluate(axis => {
    const s = document.querySelector('.s');
    return axis === 'block' ? s.scrollTop + s.clientHeight >= s.scrollHeight - 1 : s.scrollLeft + s.clientWidth >= s.scrollWidth - 1;
  }, c.axis);
  for (let step = 0; step < 20 && !(await atEnd()); step++) {
    await page.mouse.wheel(c.axis === 'inline' ? 200 : 0, c.axis === 'block' ? 200 : 0);
    await page.waitForTimeout(100);
  }
  expect(await atEnd(), 'scrolled to the end').toBe(c.scrolls);
  const hit = await page.evaluate(() => {
    const r = document.querySelector('.last').getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.classList.contains('last') ?? false;
  });
  expect(hit, 'last child visible').toBe(c.scrolls);
});
