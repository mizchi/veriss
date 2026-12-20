import {test, expect} from '@playwright/test';
import {readFile, writeFile} from 'node:fs/promises';
import {extractCriticalCSS} from '../packages/veriss/src/critical.mjs';
import {paintCase, shiftCase, layerCase, inkCase} from './support/critical-shift-fuzz.mjs';

const runtime = await readFile(new URL('../packages/veriss/src/runtime.mjs', import.meta.url), 'utf8');
// runtime.mjs imports the data-veriss reader next to it.
const verissAttribute = await readFile(new URL('../packages/veriss/src/veriss-attribute.mjs', import.meta.url), 'utf8');
const seed = Number(process.env.FUZZ_SEED ?? 1), first = Number(process.env.FUZZ_FIRST ?? 0);
const count = Number(process.env.FUZZ_CASES ?? 12);
if (![first, count, seed].every(Number.isSafeInteger) || first < 0 || count < 0) throw new Error('Use an integer seed and nonnegative case range');
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const styles = (c, css) => c.html.replace('<body>', `<head><style>${css}</style></head><body>`);
function extract(c, accessibility = false) {
  const profile = {name: 'sample', viewport: {min: c.width, max: c.width, height: {min: c.height, max: c.height}}};
  return extractCriticalCSS(c.html, {css: c.css, explain: true, profiles: [profile], accessibility});
}

async function measurePaint(page, c) {
  const result = extract(c);
  const draw = async css => {
    await page.setContent(styles(c, css));
    return {image: await page.screenshot(), color: await page.locator('.strip').evaluate(e => getComputedStyle(e).backgroundColor)};
  };
  const full = await draw(c.css), firstView = await draw(result.css);
  const control = await draw(c.css.replace(c.paint, ''));
  return {paintVisible: !full.image.equals(control.image), status: result.profiles[0].status, kept: result.kept, dropped: result.dropped, color: full.color,
    extractedColor: firstView.color, samePixels: full.image.equals(firstView.image)};
}

async function measureShift(page, c) {
  const result = extract(c, true);
  await page.route('http://shift.test/', route => route.fulfill({contentType: 'text/html', body: styles(c, c.css)}), {times: 1});
  await page.goto('http://shift.test/');
  const supported = await page.evaluate(async criticalPath => {
    const {observeLayoutShifts} = await import('/runtime.mjs');
    window.events = [];
    window.monitor = observeLayoutShifts({criticalPath, onShift: e => window.events.push(e)});
    return window.monitor.supported;
  }, result.criticalPath);
  await settle(page);
  const top = () => page.locator('#story').evaluate(el => el.getBoundingClientRect().top);
  const before = await top();
  if (c.action === 'hover') await page.locator('.trigger').hover();
  else if (c.action === 'tab') await page.keyboard.press('Tab');
  else if (c.action === 'click') await page.locator('.trigger').click();
  else await page.locator('.trigger').evaluate((el, action) => {
    if (action === 'resize') el.classList.add('changed');
    else if (action === 'insert') el.insertAdjacentHTML('afterend', '<div class="new"></div>');
    else if (action === 'animation') el.getAnimations().forEach(a => a.finish());
    else if (action === 'carousel') { el.firstElementChild.hidden = true; el.lastElementChild.hidden = false; }
    else el.focus({preventScroll: true});
  }, c.action);
  await settle(page);
  const delta = await top() - before;
  const excused = ['click', 'tab'].includes(c.action);
  if (supported && delta !== 0 && !excused) await page.waitForFunction(() => window.monitor.cls > 0, null, {timeout: 2500});
  const observed = await page.evaluate(() => {
    window.monitor.disconnect();
    return {cls: window.monitor.cls, attributed: window.events.some(e => e.sources.some(s => s.target?.name === 'story'))};
  });
  return {status: result.profiles[0].status, delta, excused, supported, ...observed,
    candidates: result.criticalPath.contracts[0].candidates.map(d => d.code)};
}

async function measureLayer(page, c) {
  const profile = {name: 'sample', viewport: {min: c.width, max: c.width, height: {min: c.height, max: c.height}},
    scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]};
  const result = extractCriticalCSS(c.html, {css: c.css, profiles: [profile]});
  await page.setContent(styles(c, c.css));
  const top = await page.locator('.tile').evaluate(el => el.getBoundingClientRect().top);
  const full = await page.screenshot();
  await page.setContent(styles(c, result.css));
  return {status: result.profiles[0].status, top, critical: result.elements.find(e => e.classes.includes('tile')).critical,
    samePixels: full.equals(await page.screenshot())};
}

async function measureInk(page, c) {
  const profile = {name: 'fold', viewport: {min: c.width, max: c.width, height: {min: c.height, max: c.height}},
    scrollbars: [{name: 'overlay', inlineSize: 0, blockSize: 0}]};
  const result = extractCriticalCSS(c.html, {css: c.css, profiles: [profile]});
  const draw = async css => {
    await page.setContent(styles(c, css));
    return {top: await page.locator('.ink').evaluate(el => el.getBoundingClientRect().top), pixels: await page.screenshot()};
  };
  const full = await draw(c.css), critical = await draw(result.css);
  const control = await draw(c.css + '.ink{box-shadow:none!important;outline:none!important;filter:none!important;text-shadow:none!important}');
  return {status: result.profiles[0].status, top: full.top, controlTop: control.top, paintVisible: !full.pixels.equals(control.pixels),
    samePixels: full.pixels.equals(critical.pixels), dropped: result.dropped};
}

const generators = {paint: paintCase, shift: shiftCase, layer: layerCase, ink: inkCase};
for (const [family, generate] of Object.entries(generators)) test(`fuzz critical CSS and CLS: ${family}`, async ({page}, info) => {
  test.setTimeout(90_000 + count * 6000);
  const rows = [];
  if (family === 'shift') await page.route('http://shift.test/runtime.mjs', route => route.fulfill({contentType: 'text/javascript', body: runtime}));
  if (family === 'shift') await page.route('http://shift.test/veriss-attribute.mjs', route => route.fulfill({contentType: 'text/javascript', body: verissAttribute}));
  // CI uses FUZZ_CASES=0. Exercise the regressions, breakpoint edges, and several
  // controls that paint without moving a box even in that short run.
  const smoke = {ink: [0, 1, 3, 7, 10, 12, 25, 37, 50], paint: [0, 1, 2, 3, 4, 7, 8, 14], layer: [0, 1, 2, 3, 4, 8, 11, 12],
    shift: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 19, 24, 39, 40, 55, 60, 79]};
  const indices = count === 0 ? smoke[family] : Array.from({length: count}, (_, i) => first + i);
  try {
    for (const i of indices) {
      const c = generate(seed, i);
      await page.setViewportSize({width: c.width, height: c.height});
      // Keep the pointer outside the trigger before painting a new document.
      await page.mouse.move(c.width - 1, c.height - 1);
      const label = JSON.stringify(c);
      const row = {browser: info.project.name, family, ...c};
      rows.push(row);
      try {
        if (family === 'paint') {
          Object.assign(row, await measurePaint(page, c));
          // Context selectors on an externally referenced <use> shape can paint differently
          // across engines. Record that observation and compare full vs extracted in each engine.
          if (!(c.form === 'use' && c.paint.split('{')[0].includes(' '))) expect.soft(row.paintVisible, label).toBe(true);
          expect.soft(row.color, label).toBe(c.important ? 'rgb(255, 238, 221)' : 'rgb(17, 34, 51)');
          expect.soft(row.samePixels, label).toBe(true);
          expect.soft(row.dropped, label).toBeGreaterThan(0);
        } else if (family === 'ink') {
          Object.assign(row, await measureInk(page, c));
          expect.soft(row.status, label).toBe('verified');
          expect.soft(row.dropped, label).toBeGreaterThan(0);
          expect.soft(row.top - c.height, label).toBe(c.distance);
          expect.soft(row.controlTop, label).toBe(row.top);
          expect.soft(row.samePixels, label).toBe(true);
          if (['inactive-media', 'clipped'].includes(c.mode) || ['none', 'inset', 'down'].includes(c.effect)) {
            expect.soft(row.paintVisible, label).toBe(false);
          } else if (['shadow', 'mixed', 'spread', 'outline', 'offset', 'drop-shadow', 'var'].includes(c.effect)) {
            expect.soft(row.paintVisible, label).toBe(c.reach > c.distance);
          }
        } else if (family === 'layer') {
          Object.assign(row, await measureLayer(page, c));
          expect.soft(row.status, label).toBe('verified');
          expect.soft(row.critical, label).toBe(row.top <= c.height);
          expect.soft(row.samePixels, label).toBe(true);
        } else {
          Object.assign(row, await measureShift(page, c));
          const moves = !c.gated && (c.action === 'insert' || ['height', 'padding-bottom', 'border-bottom', 'margin-bottom'].includes(c.effect));
          expect.soft(row.delta !== 0, label).toBe(moves);
          if (!['resize', 'insert'].includes(c.action)) expect.soft(row.candidates.length > 0, label).toBe(moves);
          if (info.project.name === 'chromium') expect.soft(row.supported, label).toBe(true);
          if (row.supported) {
            expect.soft(row.cls > 0, label).toBe(moves && !row.excused);
            expect.soft(row.attributed, label).toBe(moves && !row.excused);
          } else expect.soft(row.cls, label).toBeNull();
        }
      } catch (error) { row.error = error.message; throw new Error(label, {cause: error}); }
    }
  } finally {
    await writeFile(info.outputPath('cases.jsonl'), rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  }
});
