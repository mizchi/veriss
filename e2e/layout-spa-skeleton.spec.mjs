import {test, expect} from '@playwright/test';
import {readFile, writeFile} from 'node:fs/promises';
import {generateSkeleton, packSkeleton} from '../packages/veriss/src/skeleton.mjs';

const runtime = await readFile(new URL('../packages/veriss/src/runtime.mjs', import.meta.url), 'utf8');
// runtime.mjs imports the data-veriss reader next to it.
const verissAttribute = await readFile(new URL('../packages/veriss/src/veriss-attribute.mjs', import.meta.url), 'utf8');
const codecModules = await Promise.all(['skeleton-unpack.mjs', 'skeleton-vocabulary.mjs'].map(async name =>
  [name, await readFile(new URL('../packages/veriss/src/' + name, import.meta.url), 'utf8')]));
const content = '<section class="cards"><div class="hero" data-veriss="skeleton: placeholder"></div><div class="summary" data-veriss="skeleton: placeholder"></div></section>';
const css = '*{box-sizing:border-box;margin:0}.cards{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}' +
  '.hero{height:20vw;background:#8ac}.summary{height:52px;background:#9a8}' +
  '@media(min-width:600px){.summary{height:100px}}';
const viewport = {min: 320, max: 1024, height: {min: 400, max: 900}};
const shell = '<!doctype html><html lang="en"><body><header></header><main data-veriss="skeleton: outlet">' + content + '</main><footer id="footer"></footer></body></html>';
const sheet = css + 'header{height:34px}#footer{height:100px;background:#758}body{overflow-anchor:none}';
const plan = generateSkeleton(shell, {css: sheet, viewport});

async function openRoute(page) {
  for (const [name, body] of codecModules) {
    await page.route('http://skeleton.test/' + name, r => r.fulfill({contentType: 'text/javascript', body}));
  }
  await page.route('http://skeleton.test/runtime.mjs', r => r.fulfill({contentType: 'text/javascript', body: runtime}));
  await page.route('http://skeleton.test/veriss-attribute.mjs', route => route.fulfill({contentType: 'text/javascript', body: verissAttribute}));
  await page.route('http://skeleton.test/', r => r.fulfill({contentType: 'text/html', body:
    `<!doctype html><html lang="en"><head><style>${sheet}</style></head><body><header></header><main data-veriss="skeleton: outlet"></main></body></html>`}));
  await page.goto('http://skeleton.test/');
}
// The SPA installs the reservation and its persistent footer in the same initial render.
function appendFooter() {
  const footer = document.createElement('footer');
  footer.id = 'footer';
  document.body.append(footer);
}
const painted = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
const rectangles = loc => loc.evaluateAll(nodes => nodes.map(n => {const b = n.getBoundingClientRect(); return [b.x, b.y, b.width, b.height];}));

test('responsive geometry reserves the route and prevents the footer shift on SPA commit', async ({page, browserName}, info) => {
  const observations = [];
  expect(plan.status, JSON.stringify(plan)).toBe('ready');
  for (const [width, reserved] of [[390, false], [390, true], [599, true], [600, true], [900, true]]) {
    await page.setViewportSize({width, height: 700});
    await openRoute(page);
    await page.evaluate(async ({reserved, plan}) => {
      const {applySkeleton, observeLayoutShifts} = await import('/runtime.mjs');
      window.monitor = observeLayoutShifts();
      if (reserved) {
        const {unpackSkeleton} = await import('/skeleton-unpack.mjs');
        window.loading = applySkeleton(document.querySelector('main'), unpackSkeleton(plan), {nonce: 'route'});
      }
    }, {reserved, plan: packSkeleton(plan)});
    await page.evaluate(appendFooter);
    await painted(page);
    const top = () => page.locator('footer').evaluate(el => el.getBoundingClientRect().top);
    const before = await top(), blocks = await rectangles(page.locator('main i'));
    await page.evaluate(({content, reserved}) => {
      const t = document.createElement('template');
      t.innerHTML = content;
      if (reserved) window.loading.replace(t.content);
      else document.querySelector('main').replaceChildren(t.content);
    }, {content, reserved});
    await painted(page);
    const after = await top();
    if (reserved) {
      expect(before).toBe(after);
      expect(blocks).toEqual(await rectangles(page.locator('[data-veriss="skeleton: placeholder"]')));
    } else expect(after - before).toBeGreaterThan(100);
    if (browserName === 'chromium' && !reserved) await expect.poll(() => page.evaluate(() => window.monitor.cls)).toBeGreaterThan(0);
    const result = await page.evaluate(() => {const {supported, cls} = window.monitor; window.monitor.disconnect(); return {supported, cls};});
    if (reserved && result.supported) expect(result.cls).toBe(0);
    if (!result.supported) expect(result.cls).toBeNull();
    observations.push({width, reserved, before, after, ...result});
  }
  await writeFile(info.outputPath('geometry-and-cls.json'), JSON.stringify(observations));
});

test('navigation ownership, resize, and framework cleanup', async ({page}) => {
  await page.setViewportSize({width: 400, height: 700});
  await openRoute(page);
  await page.evaluate(async plan => {
    const {applySkeleton} = await import('/runtime.mjs');
    const outlet = document.querySelector('main');
    outlet.setAttribute('aria-busy', 'false');
    window.old = applySkeleton(outlet, plan);
    window.current = applySkeleton(outlet, plan);
  }, plan);
  await page.evaluate(appendFooter);
  expect(await page.evaluate(() => [window.old.remove(), window.old.replace('stale')])).toEqual([false, false]);
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('main > div')).toHaveAttribute('inert', '');
  await page.setViewportSize({width: 700, height: 700});
  expect(await page.locator('footer').evaluate(el => el.offsetTop)).toBe(282);
  await page.evaluate(() => {document.querySelector('main').replaceChildren('framework route');});
  expect(await page.evaluate(() => window.current.replace('stale'))).toBe(false);
  await expect(page.locator('main')).toHaveText('framework route');
  await expect(page.locator('main')).toHaveAttribute('aria-busy', 'false');
});

test('reserving the border box alone loses margins collapsed outside the outlet', async ({page}) => {
  const shell = '<html><body><header></header><main data-veriss="skeleton: outlet"><article></article></main><footer></footer></body></html>';
  const css = '*{margin:0}header,footer{height:30px}article{height:100px;margin:20px 0 40px}';
  expect(generateSkeleton(shell, {css, viewport}).status).toBe('unknown');
  await page.setContent(shell);
  await page.addStyleTag({content: css});
  const top = () => page.locator('footer').evaluate(el => el.getBoundingClientRect().top);
  expect(await top()).toBe(190);
  await page.locator('main').evaluate(el => {
    const placeholder = document.createElement('div');
    placeholder.style.height = el.getBoundingClientRect().height + 'px';
    el.replaceChildren(placeholder);
  });
  expect(await top()).toBe(130);
});

test('seeded responsive grids retain card and footer geometry', async ({page}, info) => {
  let seed = 91248;
  function pick(min, max) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return min + seed % (max - min + 1);
  }
  const observations = [];
  await openRoute(page);
  for (let i = 0; i < 24; i++) {
    const width = pick(330, 990), height = pick(410, 860), gap = pick(0, 22), breakpoint = pick(435, 800), count = pick(2, 4);
    const columns = pick(1, 2), unit = pick(0, 1) ? 'vw' : 'vh';
    const cards = Array.from({length: count}, (_, j) => '<div data-veriss="skeleton: placeholder" class="p' + j + '"></div>').join('');
    const sheet = '*{box-sizing:border-box;margin:0}header{height:' + pick(10, 70) + 'px}footer{height:70px}' +
      'section{display:grid;gap:' + gap + 'px;grid-template-columns:repeat(' + columns + ',minmax(0,1fr))}' +
      Array.from({length: count}, (_, j) => '.p' + j + '{height:calc(' + pick(5, 50) + 'px + ' + pick(2, 12) + unit + ')}').join('') +
      '@media(min-width:' + breakpoint + 'px){.p0{height:' + pick(80, 160) + 'px}}';
    const shell = '<!doctype html><html><body><header></header><main data-veriss="skeleton: outlet"><section>' + cards + '</section></main><footer></footer></body></html>';
    const plan = generateSkeleton(shell, {css: sheet, viewport: {min: 320, max: 1000, height: {min: 400, max: 900}}});
    expect(plan.status, 'case ' + i).toBe('ready');
    await page.setViewportSize({width, height});
    await page.setContent(shell);
    await page.addStyleTag({content: sheet});
    const expected = await rectangles(page.locator('[data-veriss="skeleton: placeholder"]'));
    const footerTop = () => page.locator('footer').evaluate(el => el.getBoundingClientRect().top);
    const top = await footerTop();
    await page.evaluate(async packed => {
      const {applySkeleton} = await import('/runtime.mjs');
      const {unpackSkeleton} = await import('/skeleton-unpack.mjs');
      applySkeleton(document.querySelector('main'), unpackSkeleton(packed));
    }, packSkeleton(plan));
    const actual = await rectangles(page.locator('main i'));
    expect(actual, 'case ' + i).toHaveLength(expected.length);
    const cardDelta = Math.max(...expected.flatMap((r, j) => r.map((v, k) => Math.abs(actual[j][k] - v))));
    const footerDelta = Math.abs(await footerTop() - top);
    expect(Math.max(cardDelta, footerDelta), 'case ' + i).toBeLessThan(0.125); // account for layout-unit rounding
    observations.push({i, width, height, columns, gap, unit, breakpoint, cardDelta, footerDelta});
  }
  await writeFile(info.outputPath('seed-91248.json'), JSON.stringify(observations));
});

test('a navigation started by the aria-busy callback keeps ownership', async ({page}) => {
  await openRoute(page);
  const result = await page.evaluate(async plan => {
    const {applySkeleton} = await import('/runtime.mjs');
    let next;
    customElements.define('route-outlet', class extends HTMLElement {
      static observedAttributes = ['aria-busy'];
      attributeChangedCallback(_, oldValue, newValue) {
        if (oldValue === null && newValue === 'true') next = applySkeleton(this, plan);
      }
    });
    const outlet = document.createElement('route-outlet');
    document.body.append(outlet);
    const first = applySkeleton(outlet, plan);
    return [first.replace('old'), next.replace('new'), outlet.textContent, outlet.getAttribute('aria-busy')];
  }, plan);
  expect(result).toEqual([false, true, 'new', null]);
});

test('a shell that changes height through :has cannot keep its footer still', async ({page}) => {
  const shell = '<html><body><header></header><main data-veriss="skeleton: outlet"><article class="hero"></article></main><footer></footer></body></html>';
  const css = '*{margin:0}header,footer{height:20px}body:has(.hero) header{height:60px}.hero{height:100px}';
  await page.setContent(shell);
  await page.addStyleTag({content: css});
  const top = () => page.locator('footer').evaluate(el => el.getBoundingClientRect().top);
  expect(await top()).toBe(160);
  await page.locator('.hero').evaluate(el => { el.className = ''; el.style.height = '100px'; });
  expect(await top()).toBe(120);
  expect(generateSkeleton(shell, {css, viewport}).status).toBe('unknown');
});

test('compact grid selectors retain responsive overrides and the viewport bounds', async ({page}) => {
  const html = '<main><section>' + '<div data-veriss="skeleton: placeholder"></div>'.repeat(12) + '</section></main>';
  const css = '*{margin:0}section{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}section>div{height:30px}' +
    '@media(min-width:500px){section>div:nth-child(3n){height:60px}}' +
    '@media(min-width:700px){section>div:nth-child(3n){height:80px}}';
  const plan = generateSkeleton(html, {css, viewport});
  expect(plan.status).toBe('ready');
  await openRoute(page);
  for (const width of [319, 499, 500, 699, 700]) {
    await page.setViewportSize({width, height: 700});
    await page.setContent(html);
    await page.addStyleTag({content: css});
    const expected = await rectangles(page.locator('[data-veriss="skeleton: placeholder"]'));
    const originalHeight = await page.locator('main').evaluate(el => el.offsetHeight);
    await page.evaluate(async packed => {
      const {applySkeleton} = await import('/runtime.mjs');
      const {unpackSkeleton} = await import('/skeleton-unpack.mjs');
      applySkeleton(document.querySelector('main'), unpackSkeleton(packed));
    }, packSkeleton(plan));
    expect(await page.locator('main').evaluate(el => el.offsetHeight)).toBe(width < viewport.min ? 0 : originalHeight);
    if (width >= viewport.min) {
      const actual = await rectangles(page.locator('main i'));
      expect(actual).toHaveLength(expected.length);
      for (const [i, rect] of actual.entries()) for (const [j, v] of rect.entries()) {
        expect(Math.abs(v - expected[i][j]), `width ${width}, card ${i}`).toBeLessThan(0.125);
      }
    }
  }
});
