import {readFile} from 'node:fs/promises';
import {test, expect} from '@playwright/test';
import {extractCriticalCSS} from '../packages/veriss/src/critical.mjs';

const runtime = await readFile(new URL('../packages/veriss/src/runtime.mjs', import.meta.url), 'utf8');
// runtime.mjs imports the data-veriss reader next to it.
const verissAttribute = await readFile(new URL('../packages/veriss/src/veriss-attribute.mjs', import.meta.url), 'utf8');
const html = '<!doctype html><html lang="en"><body><div class="banner"></div><div id="story" class="story" data-veriss="noshift: story" data-veriss-src-line="12"></div><footer></footer></body></html>';

for (const reserved of [false, true]) test(`hover shift from a banner (space reserved: ${reserved})`, async ({page, browserName}) => {
  const css = `*{margin:0}
.banner{height:${reserved ? 100 : 80}px;background:navy}
.banner:hover{height:100px;background:blue}
.story{height:1200px;background:gray}
footer{height:25px}`;
  const {criticalPath, css: firstView} = extractCriticalCSS(html, {css, explain: true});
  expect(firstView).not.toContain('footer');
  const target = criticalPath.contracts[0];
  expect(target.candidates.length > 0).toBe(!reserved);
  await page.setViewportSize({width: 390, height: 844});
  await page.route('http://runtime.test/', route => route.fulfill({contentType: 'text/html',
    body: html.replace('<body>', `<head><style>${firstView}</style></head><body>`)}));
  await page.route('http://runtime.test/runtime.mjs', route => route.fulfill({contentType: 'text/javascript', body: runtime}));
  await page.route('http://runtime.test/veriss-attribute.mjs', route => route.fulfill({contentType: 'text/javascript', body: verissAttribute}));
  await page.goto('http://runtime.test/');
  await page.mouse.move(300, 200);
  const supported = await page.evaluate(async trace => {
    const {observeLayoutShifts} = await import('/runtime.mjs');
    window.events = [];
    window.monitor = observeLayoutShifts({criticalPath: trace, onShift: e => window.events.push(e)});
    return window.monitor.supported;
  }, criticalPath);
  const settle = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
  await settle();
  const top = () => page.locator('#story').evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  await page.mouse.move(20, 20);
  await settle();
  expect(await top() - before).toBe(reserved ? 0 : 20);
  if (browserName === 'chromium') expect(supported).toBe(true);
  if (!supported) {
    expect(await page.evaluate(() => window.monitor.cls)).toBeNull();
  } else if (reserved) {
    await page.evaluate(() => window.monitor.assertBudget(0));
  } else {
    await expect.poll(() => page.evaluate(() => window.monitor.cls)).toBeGreaterThan(0);
    const failure = await page.evaluate(() => {
      try { window.monitor.assertBudget(0); } catch (e) { return e.cause; }
    });
    const shifted = failure.sources.find(s => s.selector === '#story');
    expect(shifted.line).toBe(12);
    expect(shifted.currentRect.y - shifted.previousRect.y).toBe(20);
    expect(shifted.target.path).toBe(target.path);
    const [candidate] = shifted.target.candidates;
    expect(candidate.message).toMatch(/reserve the space/);
    expect(criticalPath.rules.filter(r => r.paths?.includes(candidate.triggerPath))).toContainEqual(
      expect.objectContaining({rule: '.banner:hover', line: 3}));
  }
  await page.evaluate(() => window.monitor.disconnect());
});
